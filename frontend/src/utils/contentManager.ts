// Content Management System for DIGM Platform
// Handles content upload, encryption, and GitHub repository management

import { GitHubStorageManager, ContentAddress, EncryptedContent, ContentMetadata, UploadResult, TrackUploadResult } from './githubStorage';
import { AccessControlManager, ListenRights } from './accessControl';
import CryptoJS from 'crypto-js';

export interface AlbumData {
  id: string;
  title: string;
  artist: string;
  artistAddress: string;
  genre: string;
  priceXFG: number;
  coverArt?: File;
  tracks: TrackData[];
  totalSize: number;
  createdAt: number;
}

export interface TrackData {
  id: string;
  albumId: string;
  title: string;
  artist: string;
  file: File;
  duration: number;
  trackIndex: number;
  metadata: TrackMetadata;
}

export interface TrackMetadata {
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number;
  duration: number;
  bitrate: number;
  sampleRate: number;
  channels: number;
}

export interface UploadProgress {
  albumId: string;
  trackId: string;
  stage: 'encrypting' | 'uploading' | 'processing' | 'complete' | 'error';
  progress: number;
  message: string;
}

export interface ContentAccessResult {
  content: Uint8Array;
  accessType: 'stream' | 'download';
  expiresAt?: number;
  canDownload: boolean;
  license: ListenRights;
}

class ContentManager {
  private githubStorage: GitHubStorageManager;
  private accessControl: AccessControlManager;
  private uploadCallbacks: Map<string, (progress: UploadProgress) => void>;

  constructor(
    githubStorage: GitHubStorageManager,
    accessControl: AccessControlManager
  ) {
    this.githubStorage = githubStorage;
    this.accessControl = accessControl;
    this.uploadCallbacks = new Map();
  }

  // Upload complete album
  async uploadAlbum(
    album: AlbumData,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<UploadResult> {
    const results: TrackUploadResult[] = [];
    const progressCallback = (progress: UploadProgress) => {
      onProgress?.(progress);
      this.uploadCallbacks.set(progress.trackId, onProgress);
    };

    try {
      // 1. Upload cover art if provided
      let coverArtHash: string | undefined;
      if (album.coverArt) {
        coverArtHash = await this.uploadCoverArt(album.id, album.coverArt);
      }

      // 2. Upload each track
      for (let i = 0; i < album.tracks.length; i++) {
        const track = album.tracks[i];
        
        try {
          progressCallback({
            albumId: album.id,
            trackId: track.id,
            stage: 'encrypting',
            progress: 0,
            message: `Encrypting ${track.title}...`
          });

          // Encrypt track
          const encryptedTrack = await this.encryptTrack(track);
          
          progressCallback({
            albumId: album.id,
            trackId: track.id,
            stage: 'uploading',
            progress: 50,
            message: `Uploading ${track.title}...`
          });

          // Create metadata
          const metadata: ContentMetadata = {
            albumId: album.id,
            trackIndex: track.trackIndex,
            title: track.title,
            artist: track.artist,
            duration: track.duration,
            genre: album.genre,
            priceXFG: album.priceXFG,
            listenRights: await this.createInitialListenRights(album.id, album.artistAddress)
          };

          // Upload to GitHub
          const contentAddress = await this.githubStorage.uploadContent(
            encryptedTrack,
            metadata
          );

          progressCallback({
            albumId: album.id,
            trackId: track.id,
            stage: 'processing',
            progress: 75,
            message: `Processing ${track.title}...`
          });

          // Create track result
          const trackResult: TrackUploadResult = {
            trackId: track.id,
            contentAddress,
            listenRights: metadata.listenRights,
            status: 'uploaded'
          };

          results.push(trackResult);

          progressCallback({
            albumId: album.id,
            trackId: track.id,
            stage: 'complete',
            progress: 100,
            message: `${track.title} uploaded successfully`
          });

        } catch (error) {
          console.error(`Failed to upload track ${track.title}:`, error);
          
          results.push({
            trackId: track.id,
            contentAddress: {} as ContentAddress,
            listenRights: {} as ListenRights,
            status: 'failed'
          });

          progressCallback({
            albumId: album.id,
            trackId: track.id,
            stage: 'error',
            progress: 0,
            message: `Failed to upload ${track.title}: ${error}`
          });
        }
      }

      return {
        albumId: album.id,
        tracks: results,
        totalSize: album.totalSize,
        uploadTime: Date.now()
      };

    } catch (error) {
      throw new Error(`Failed to upload album: ${error}`);
    }
  }

  // Encrypt track for storage
  private async encryptTrack(track: TrackData): Promise<EncryptedContent> {
    try {
      // Read file data
      const fileData = await this.readFileAsUint8Array(track.file);
      
      // Generate encryption key
      const encryptionKey = this.generateEncryptionKey(track.id);
      
      // Encrypt data
      const encryptedData = await this.encryptData(fileData, encryptionKey);
      
      // Calculate hash
      const hash = await this.calculateHash(fileData);
      
      // Create file paths
      const filePath = `encrypted-albums/${track.albumId}/track_${track.trackIndex.toString().padStart(2, '0')}.enc`;
      const metadataPath = `metadata/${track.albumId}/track_${track.trackIndex.toString().padStart(2, '0')}.json`;

      return {
        hash,
        encryptedData,
        originalSize: fileData.length,
        encryptedSize: encryptedData.length,
        encryptionKey,
        filePath,
        metadataPath
      };

    } catch (error) {
      throw new Error(`Failed to encrypt track: ${error}`);
    }
  }

  // Read file as Uint8Array
  private async readFileAsUint8Array(file: File): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = () => {
        const arrayBuffer = reader.result as ArrayBuffer;
        resolve(new Uint8Array(arrayBuffer));
      };
      
      reader.onerror = () => {
        reject(new Error('Failed to read file'));
      };
      
      reader.readAsArrayBuffer(file);
    });
  }

  // Generate encryption key
  private generateEncryptionKey(trackId: string): string {
    const key = CryptoJS.lib.WordArray.random(256/8);
    return key.toString();
  }

  // Encrypt data
  private async encryptData(data: Uint8Array, key: string): Promise<Uint8Array> {
    const iv = CryptoJS.lib.WordArray.random(128/8);
    
    const encrypted = CryptoJS.AES.encrypt(
      CryptoJS.lib.WordArray.create(data),
      key,
      { iv: iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
    );

    // Convert to Uint8Array
    const encryptedArray = new Uint8Array(encrypted.ciphertext.words.length * 4);
    for (let i = 0; i < encrypted.ciphertext.words.length; i++) {
      const word = encrypted.ciphertext.words[i];
      encryptedArray[i * 4] = (word >>> 24) & 0xff;
      encryptedArray[i * 4 + 1] = (word >>> 16) & 0xff;
      encryptedArray[i * 4 + 2] = (word >>> 8) & 0xff;
      encryptedArray[i * 4 + 3] = word & 0xff;
    }

    return encryptedArray;
  }

  // Calculate SHA256 hash
  private async calculateHash(data: Uint8Array): Promise<string> {
    const hash = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(data));
    return hash.toString();
  }

  // Upload cover art
  private async uploadCoverArt(albumId: string, coverArt: File): Promise<string> {
    try {
      const fileData = await this.readFileAsUint8Array(coverArt);
      const hash = await this.calculateHash(fileData);
      
      // Upload to GitHub (simplified for now)
      // In a real implementation, this would use the GitHub storage manager
      console.log(`Cover art uploaded for album ${albumId}: ${hash}`);
      
      return hash;
    } catch (error) {
      throw new Error(`Failed to upload cover art: ${error}`);
    }
  }

  // Create initial listen rights
  private async createInitialListenRights(
    albumId: string,
    artistAddress: string
  ): Promise<ListenRights> {
    return {
      licenseId: `initial_${albumId}_${Date.now()}`,
      buyer: artistAddress, // Artist owns initial rights
      artist: artistAddress,
      amountPaid: 0,
      timestamp: Date.now(),
      txHash: '',
      canStream: true,
      canDownload: true,
      canShare: false,
      decryptionKey: '',
      accessToken: ''
    };
  }

  // Access content with license verification
  async accessContent(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ): Promise<ContentAccessResult> {
    try {
      // 1. Verify access rights
      const verification = await this.accessControl.verifyContentAccess(
        contentHash,
        userAddress,
        accessType
      );

      if (!verification.isValid) {
        throw new Error(verification.reason || 'Access denied');
      }

      // 2. Get encrypted content
      const encryptedContent = await this.githubStorage.getContentFromGitHub(contentHash);
      
      // 3. Decrypt content
      const decryptedContent = await this.decryptContent(
        encryptedContent.encryptedData,
        encryptedContent.encryptionKey
      );

      return {
        content: decryptedContent,
        accessType,
        expiresAt: verification.license?.expiresAt,
        canDownload: verification.license?.canDownload || false,
        license: verification.license!
      };

    } catch (error) {
      throw new Error(`Failed to access content: ${error}`);
    }
  }

  // Decrypt content
  private async decryptContent(
    encryptedData: Uint8Array,
    key: string
  ): Promise<Uint8Array> {
    try {
      const iv = CryptoJS.lib.WordArray.random(128/8); // In real implementation, IV would be stored
      const ciphertext = CryptoJS.lib.WordArray.create(encryptedData);
      
      const decrypted = CryptoJS.AES.decrypt(
        { ciphertext: ciphertext },
        key,
        { iv: iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
      );

      const decryptedArray = new Uint8Array(decrypted.sigBytes);
      for (let i = 0; i < decrypted.sigBytes; i++) {
        decryptedArray[i] = (decrypted.words[Math.floor(i / 4)] >>> (24 - (i % 4) * 8)) & 0xff;
      }

      return decryptedArray;
    } catch (error) {
      throw new Error(`Failed to decrypt content: ${error}`);
    }
  }

  // Create blob URL for audio playback
  createAudioBlobUrl(content: Uint8Array, mimeType: string = 'audio/mpeg'): string {
    const blob = new Blob([content], { type: mimeType });
    return URL.createObjectURL(blob);
  }

  // Clean up blob URL
  cleanupBlobUrl(url: string): void {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }

  // Get content metadata
  async getContentMetadata(contentHash: string): Promise<ContentMetadata | null> {
    try {
      const contentAddress = this.githubStorage.getContentRegistry().get(contentHash);
      if (!contentAddress) {
        return null;
      }

      // In a real implementation, this would fetch metadata from GitHub
      // For now, return basic metadata
      return {
        albumId: contentAddress.albumId,
        trackIndex: contentAddress.trackIndex,
        title: 'Unknown Track',
        artist: 'Unknown Artist',
        duration: 0,
        genre: 'Unknown',
        priceXFG: 0,
        listenRights: contentAddress.listenRights
      };
    } catch (error) {
      console.error('Failed to get content metadata:', error);
      return null;
    }
  }

  // Get upload progress
  getUploadProgress(trackId: string): UploadProgress | null {
    // In a real implementation, this would track upload progress
    return null;
  }

  // Cancel upload
  cancelUpload(trackId: string): boolean {
    // In a real implementation, this would cancel ongoing uploads
    this.uploadCallbacks.delete(trackId);
    return true;
  }

  // Get storage statistics
  getStorageStats(): {
    totalContent: number;
    totalSize: number;
    repositories: number;
    licenses: number;
  } {
    const registry = this.githubStorage.getContentRegistry();
    const accessStats = this.accessControl.getAccessStats();
    
    let totalSize = 0;
    for (const content of registry.values()) {
      totalSize += content.encryptedSize;
    }

    return {
      totalContent: registry.size,
      totalSize,
      repositories: this.githubStorage.getRepositoryStats().length,
      licenses: accessStats.totalLicenses
    };
  }
}

// Create singleton instance
let contentManager: ContentManager | null = null;

export const initializeContentManager = (
  githubStorage: GitHubStorageManager,
  accessControl: AccessControlManager
): ContentManager => {
  if (!contentManager) {
    contentManager = new ContentManager(githubStorage, accessControl);
  }
  return contentManager;
};

export const getContentManager = (): ContentManager => {
  if (!contentManager) {
    throw new Error('Content manager not initialized. Call initializeContentManager first.');
  }
  return contentManager;
};

export default ContentManager;