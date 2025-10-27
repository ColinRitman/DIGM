// GitHub Repository Storage Manager for DIGM Platform
// Public hosted file storage with listen rights integration

import { Octokit } from '@octokit/rest';
import CryptoJS from 'crypto-js';

export interface ContentAddress {
  contentHash: string;
  repository: string;
  path: string;
  commitHash: string;
  albumId: string;
  trackIndex: number;
  fileSize: number;
  encryptedSize: number;
  listenRights: ListenRights;
  encryptionKey: string;
}

export interface ListenRights {
  licenseId: string;
  buyer: string;
  artist: string;
  amountPaid: number;
  timestamp: number;
  txHash: string;
  canStream: boolean;
  canDownload: boolean;
  canShare: boolean;
  expiresAt?: number;
  decryptionKey: string;
  accessToken: string;
}

export interface EncryptedContent {
  hash: string;
  encryptedData: Uint8Array;
  originalSize: number;
  encryptedSize: number;
  encryptionKey: string;
  filePath: string;
  metadataPath: string;
}

export interface ContentMetadata {
  albumId: string;
  trackIndex: number;
  title: string;
  artist: string;
  duration: number;
  genre: string;
  priceXFG: number;
  listenRights: ListenRights;
}

export interface UploadResult {
  albumId: string;
  tracks: TrackUploadResult[];
  totalSize: number;
  uploadTime: number;
}

export interface TrackUploadResult {
  trackId: string;
  contentAddress: ContentAddress;
  listenRights: ListenRights;
  status: 'uploaded' | 'failed' | 'pending';
}

export interface AccessValidationResult {
  allowed: boolean;
  reason?: string;
  action?: string;
  license?: ListenRights;
  accessToken?: string;
}

export interface RepositoryConfig {
  name: string;
  maxSize: number;
  currentUsage: number;
  availableSpace: number;
}

class GitHubStorageManager {
  private github: Octokit;
  private repositories: Map<string, RepositoryConfig>;
  private contentRegistry: Map<string, ContentAddress>;
  private listenRights: Map<string, ListenRights[]>;

  constructor(githubToken: string) {
    this.github = new Octokit({ auth: githubToken });
    this.repositories = new Map();
    this.contentRegistry = new Map();
    this.listenRights = new Map();
    
    this.initializeRepositories();
  }

  // Initialize repository configurations
  private async initializeRepositories(): Promise<void> {
    try {
      // Get all DIGM audio repositories
      const repos = await this.github.repos.listForOrg({
        org: 'usexfg',
        type: 'public',
        per_page: 100
      });

      for (const repo of repos.data) {
        if (repo.name.startsWith('digm-audio-')) {
          const usage = await this.getRepositoryUsage(repo.name);
          this.repositories.set(repo.name, {
            name: repo.name,
            maxSize: 4 * 1024 * 1024 * 1024, // 4GB per repo
            currentUsage: usage,
            availableSpace: (4 * 1024 * 1024 * 1024) - usage
          });
        }
      }
    } catch (error) {
      console.warn('Failed to initialize repositories:', error);
    }
  }

  // Get repository usage in bytes
  private async getRepositoryUsage(repoName: string): Promise<number> {
    try {
      const response = await this.github.repos.getContent({
        owner: 'usexfg',
        repo: repoName,
        path: 'usage.json'
      });

      if (response.data && 'content' in response.data) {
        const usage = JSON.parse(
          Buffer.from(response.data.content, 'base64').toString()
        );
        return usage.totalSize || 0;
      }
    } catch (error) {
      // Repository doesn't have usage file yet
      return 0;
    }
    return 0;
  }

  // Select appropriate repository for content
  private async selectRepository(size: number): Promise<string> {
    // Find repository with enough space
    for (const [name, config] of this.repositories) {
      if (config.availableSpace >= size) {
        return name;
      }
    }

    // Create new repository if needed
    return await this.createNewRepository();
  }

  // Create new audio repository
  private async createNewRepository(): Promise<string> {
    const repoNumber = this.repositories.size + 1;
    const repoName = `digm-audio-${repoNumber}`;

    try {
      await this.github.repos.createInOrg({
        org: 'usexfg',
        name: repoName,
        description: `DIGM Audio Content Repository ${repoNumber}`,
        private: false,
        auto_init: true
      });

      // Add repository to configuration
      this.repositories.set(repoName, {
        name: repoName,
        maxSize: 4 * 1024 * 1024 * 1024, // 4GB
        currentUsage: 0,
        availableSpace: 4 * 1024 * 1024 * 1024
      });

      console.log(`Created new repository: ${repoName}`);
      return repoName;
    } catch (error) {
      throw new Error(`Failed to create repository ${repoName}: ${error}`);
    }
  }

  // Encrypt content for storage
  private async encryptContent(
    data: Uint8Array,
    password: string
  ): Promise<{ encryptedData: Uint8Array; key: string }> {
    const key = CryptoJS.lib.WordArray.random(256/8).toString();
    const iv = CryptoJS.lib.WordArray.random(128/8);
    
    const encrypted = CryptoJS.AES.encrypt(
      CryptoJS.lib.WordArray.create(data),
      key,
      { iv: iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
    );

    const encryptedData = new Uint8Array(
      encrypted.ciphertext.words.length * 4
    );
    
    for (let i = 0; i < encrypted.ciphertext.words.length; i++) {
      const word = encrypted.ciphertext.words[i];
      encryptedData[i * 4] = (word >>> 24) & 0xff;
      encryptedData[i * 4 + 1] = (word >>> 16) & 0xff;
      encryptedData[i * 4 + 2] = (word >>> 8) & 0xff;
      encryptedData[i * 4 + 3] = word & 0xff;
    }

    return {
      encryptedData,
      key: key + ':' + iv.toString()
    };
  }

  // Decrypt content for access
  private async decryptContent(
    encryptedData: Uint8Array,
    key: string
  ): Promise<Uint8Array> {
    const [keyStr, ivStr] = key.split(':');
    const iv = CryptoJS.enc.Hex.parse(ivStr);
    
    const ciphertext = CryptoJS.lib.WordArray.create(encryptedData);
    const decrypted = CryptoJS.AES.decrypt(
      { ciphertext: ciphertext },
      keyStr,
      { iv: iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
    );

    const decryptedArray = new Uint8Array(decrypted.sigBytes);
    for (let i = 0; i < decrypted.sigBytes; i++) {
      decryptedArray[i] = (decrypted.words[Math.floor(i / 4)] >>> (24 - (i % 4) * 8)) & 0xff;
    }

    return decryptedArray;
  }

  // Calculate SHA256 hash
  private async calculateHash(data: Uint8Array): Promise<string> {
    const hash = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(data));
    return hash.toString();
  }

  // Upload content to GitHub repository
  async uploadContent(
    content: EncryptedContent,
    metadata: ContentMetadata
  ): Promise<ContentAddress> {
    try {
      // 1. Select target repository
      const repoName = await this.selectRepository(content.encryptedSize);
      
      // 2. Upload encrypted file
      const fileResponse = await this.github.repos.createOrUpdateFileContents({
        owner: 'usexfg',
        repo: repoName,
        path: content.filePath,
        message: `Add encrypted audio: ${metadata.title}`,
        content: Buffer.from(content.encryptedData).toString('base64'),
        branch: 'main'
      });

      // 3. Upload metadata
      const metadataResponse = await this.github.repos.createOrUpdateFileContents({
        owner: 'usexfg',
        repo: repoName,
        path: content.metadataPath,
        message: `Add metadata: ${metadata.title}`,
        content: Buffer.from(JSON.stringify(metadata, null, 2)).toString('base64'),
        branch: 'main'
      });

      // 4. Create content address
      const contentAddress: ContentAddress = {
        contentHash: content.hash,
        repository: repoName,
        path: content.filePath,
        commitHash: fileResponse.data.commit.sha,
        albumId: metadata.albumId,
        trackIndex: metadata.trackIndex,
        fileSize: content.originalSize,
        encryptedSize: content.encryptedSize,
        listenRights: metadata.listenRights,
        encryptionKey: content.encryptionKey
      };

      // 5. Update content registry
      this.contentRegistry.set(content.hash, contentAddress);
      
      // 6. Update repository usage
      await this.updateRepositoryUsage(repoName, content.encryptedSize);

      return contentAddress;
    } catch (error) {
      throw new Error(`Failed to upload content: ${error}`);
    }
  }

  // Update repository usage
  private async updateRepositoryUsage(repoName: string, size: number): Promise<void> {
    const config = this.repositories.get(repoName);
    if (config) {
      config.currentUsage += size;
      config.availableSpace -= size;
      
      // Update usage file in repository
      await this.github.repos.createOrUpdateFileContents({
        owner: 'usexfg',
        repo: repoName,
        path: 'usage.json',
        message: 'Update repository usage',
        content: Buffer.from(JSON.stringify({
          totalSize: config.currentUsage,
          lastUpdated: Date.now()
        }, null, 2)).toString('base64'),
        branch: 'main'
      });
    }
  }

  // Get content from GitHub repository
  async getContentFromGitHub(contentHash: string): Promise<EncryptedContent> {
    const contentAddress = this.contentRegistry.get(contentHash);
    if (!contentAddress) {
      throw new Error('Content not found in registry');
    }

    try {
      // Fetch encrypted content
      const response = await this.github.repos.getContent({
        owner: 'usexfg',
        repo: contentAddress.repository,
        path: contentAddress.path
      });

      if (!('content' in response.data)) {
        throw new Error('Content not found in repository');
      }

      // Decode base64 content
      const encryptedData = new Uint8Array(
        Buffer.from(response.data.content, 'base64')
      );

      // Verify content hash
      const actualHash = await this.calculateHash(encryptedData);
      if (actualHash !== contentHash) {
        throw new Error('Content hash mismatch - possible corruption');
      }

      return {
        hash: contentHash,
        encryptedData,
        originalSize: contentAddress.fileSize,
        encryptedSize: contentAddress.encryptedSize,
        encryptionKey: contentAddress.encryptionKey,
        filePath: contentAddress.path,
        metadataPath: contentAddress.path.replace('.enc', '.json')
      };
    } catch (error) {
      throw new Error(`Failed to retrieve content: ${error}`);
    }
  }

  // Decrypt content for authorized access
  async decryptContentForAccess(
    contentHash: string,
    userAddress: string
  ): Promise<Uint8Array> {
    // 1. Verify access rights
    const hasAccess = await this.verifyAccess(contentHash, userAddress);
    if (!hasAccess) {
      throw new Error('Access denied: No valid license found');
    }

    // 2. Get encrypted content
    const encryptedContent = await this.getContentFromGitHub(contentHash);
    
    // 3. Decrypt content
    const decryptedData = await this.decryptContent(
      encryptedContent.encryptedData,
      encryptedContent.encryptionKey
    );

    return decryptedData;
  }

  // Verify user access to content
  async verifyAccess(contentHash: string, userAddress: string): Promise<boolean> {
    const contentAddress = this.contentRegistry.get(contentHash);
    if (!contentAddress) {
      return false;
    }

    // Check for valid license
    const licenses = this.listenRights.get(contentAddress.albumId) || [];
    const validLicense = licenses.find(license => 
      license.buyer === userAddress && 
      (!license.expiresAt || license.expiresAt > Date.now())
    );

    return !!validLicense;
  }

  // Create listen rights for content
  async createListenRights(
    albumId: string,
    buyerAddress: string,
    artistAddress: string,
    amountXFG: number,
    txHash: string
  ): Promise<ListenRights> {
    const license: ListenRights = {
      licenseId: `license_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      buyer: buyerAddress,
      artist: artistAddress,
      amountPaid: amountXFG,
      timestamp: Date.now(),
      txHash,
      canStream: true,
      canDownload: true,
      canShare: false,
      decryptionKey: '', // Will be set when content is accessed
      accessToken: this.generateAccessToken(buyerAddress, albumId)
    };

    // Store license
    if (!this.listenRights.has(albumId)) {
      this.listenRights.set(albumId, []);
    }
    this.listenRights.get(albumId)!.push(license);

    return license;
  }

  // Generate access token
  private generateAccessToken(userAddress: string, albumId: string): string {
    const payload = {
      user: userAddress,
      album: albumId,
      timestamp: Date.now(),
      exp: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
    };
    
    return Buffer.from(JSON.stringify(payload)).toString('base64');
  }

  // Get repository statistics
  getRepositoryStats(): RepositoryConfig[] {
    return Array.from(this.repositories.values());
  }

  // Get content registry
  getContentRegistry(): Map<string, ContentAddress> {
    return this.contentRegistry;
  }
}

// Create singleton instance
let githubStorageManager: GitHubStorageManager | null = null;

export const initializeGitHubStorage = (githubToken: string): GitHubStorageManager => {
  if (!githubStorageManager) {
    githubStorageManager = new GitHubStorageManager(githubToken);
  }
  return githubStorageManager;
};

export const getGitHubStorage = (): GitHubStorageManager => {
  if (!githubStorageManager) {
    throw new Error('GitHub storage not initialized. Call initializeGitHubStorage first.');
  }
  return githubStorageManager;
};

export default GitHubStorageManager;