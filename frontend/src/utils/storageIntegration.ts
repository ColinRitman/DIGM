// Storage Integration Layer for DIGM Platform
// Integrates GitHub storage, access control, and content management

import { GitHubStorageManager, initializeGitHubStorage } from './githubStorage';
import { AccessControlManager, initializeAccessControl } from './accessControl';
import { ContentManager, initializeContentManager, AlbumData, TrackData, UploadProgress } from './contentManager';

export interface StorageConfig {
  githubToken: string;
  fuegoRPC: string;
  autoInitialize: boolean;
}

export interface StorageStats {
  content: {
    totalContent: number;
    totalSize: number;
    repositories: number;
  };
  access: {
    totalLicenses: number;
    activeLicenses: number;
    expiredLicenses: number;
    totalRevenue: number;
  };
  system: {
    initialized: boolean;
    lastUpdate: number;
    version: string;
  };
}

class StorageIntegration {
  private githubStorage: GitHubStorageManager | null = null;
  private accessControl: AccessControlManager | null = null;
  private contentManager: ContentManager | null = null;
  private config: StorageConfig | null = null;
  private initialized: boolean = false;

  constructor() {
    // Auto-initialize if config is available
    this.autoInitialize();
  }

  // Auto-initialize from environment variables
  private async autoInitialize(): Promise<void> {
    const githubToken = process.env.REACT_APP_GITHUB_TOKEN;
    const fuegoRPC = process.env.REACT_APP_FUEGO_RPC || 'https://fuego-rpc.usexfg.org';

    if (githubToken) {
      await this.initialize({
        githubToken,
        fuegoRPC,
        autoInitialize: true
      });
    }
  }

  // Initialize storage system
  async initialize(config: StorageConfig): Promise<void> {
    try {
      this.config = config;

      // Initialize GitHub storage
      this.githubStorage = initializeGitHubStorage(config.githubToken);

      // Initialize access control
      this.accessControl = initializeAccessControl(config.fuegoRPC);

      // Initialize content manager
      this.contentManager = initializeContentManager(
        this.githubStorage,
        this.accessControl
      );

      this.initialized = true;
      console.log('Storage system initialized successfully');

    } catch (error) {
      console.error('Failed to initialize storage system:', error);
      throw new Error(`Storage initialization failed: ${error}`);
    }
  }

  // Check if system is initialized
  isInitialized(): boolean {
    return this.initialized && 
           this.githubStorage !== null && 
           this.accessControl !== null && 
           this.contentManager !== null;
  }

  // Upload album with progress tracking
  async uploadAlbum(
    album: AlbumData,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<void> {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    try {
      await this.contentManager!.uploadAlbum(album, onProgress);
      console.log(`Album ${album.id} uploaded successfully`);
    } catch (error) {
      console.error(`Failed to upload album ${album.id}:`, error);
      throw error;
    }
  }

  // Access content with license verification
  async accessContent(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ): Promise<Uint8Array> {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    try {
      const result = await this.contentManager!.accessContent(
        contentHash,
        userAddress,
        accessType
      );
      return result.content;
    } catch (error) {
      console.error(`Failed to access content ${contentHash}:`, error);
      throw error;
    }
  }

  // Create license for content purchase
  async createLicense(
    albumId: string,
    buyerAddress: string,
    artistAddress: string,
    txHash: string
  ): Promise<void> {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    try {
      await this.accessControl!.createLicenseFromTransaction(
        albumId,
        buyerAddress,
        artistAddress,
        txHash
      );
      console.log(`License created for album ${albumId}`);
    } catch (error) {
      console.error(`Failed to create license for album ${albumId}:`, error);
      throw error;
    }
  }

  // Verify user access to content
  async verifyAccess(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ): Promise<boolean> {
    if (!this.isInitialized()) {
      return false;
    }

    try {
      return await this.accessControl!.canAccessContent(
        contentHash,
        userAddress,
        accessType
      );
    } catch (error) {
      console.error(`Failed to verify access for content ${contentHash}:`, error);
      return false;
    }
  }

  // Get content metadata
  async getContentMetadata(contentHash: string) {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    try {
      return await this.contentManager!.getContentMetadata(contentHash);
    } catch (error) {
      console.error(`Failed to get metadata for content ${contentHash}:`, error);
      throw error;
    }
  }

  // Create audio blob URL for playback
  createAudioBlobUrl(content: Uint8Array, mimeType: string = 'audio/mpeg'): string {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    return this.contentManager!.createAudioBlobUrl(content, mimeType);
  }

  // Clean up blob URL
  cleanupBlobUrl(url: string): void {
    this.contentManager?.cleanupBlobUrl(url);
  }

  // Get user's licenses
  getUserLicenses(userAddress: string) {
    if (!this.isInitialized()) {
      return [];
    }

    return this.accessControl!.getUserLicenses(userAddress);
  }

  // Get storage statistics
  getStorageStats(): StorageStats {
    if (!this.isInitialized()) {
      return {
        content: { totalContent: 0, totalSize: 0, repositories: 0 },
        access: { totalLicenses: 0, activeLicenses: 0, expiredLicenses: 0, totalRevenue: 0 },
        system: { initialized: false, lastUpdate: 0, version: '1.0.0' }
      };
    }

    const contentStats = this.contentManager!.getStorageStats();
    const accessStats = this.accessControl!.getAccessStats();

    return {
      content: {
        totalContent: contentStats.totalContent,
        totalSize: contentStats.totalSize,
        repositories: contentStats.repositories
      },
      access: {
        totalLicenses: accessStats.totalLicenses,
        activeLicenses: accessStats.activeLicenses,
        expiredLicenses: accessStats.expiredLicenses,
        totalRevenue: accessStats.totalRevenue
      },
      system: {
        initialized: this.initialized,
        lastUpdate: Date.now(),
        version: '1.0.0'
      }
    };
  }

  // Clean up expired tokens and data
  async cleanup(): Promise<void> {
    if (!this.isInitialized()) {
      return;
    }

    try {
      // Clean up expired access tokens
      const cleanedTokens = this.accessControl!.cleanupExpiredTokens();
      console.log(`Cleaned up ${cleanedTokens} expired tokens`);

      // Additional cleanup tasks can be added here
      console.log('Storage cleanup completed');
    } catch (error) {
      console.error('Failed to cleanup storage:', error);
    }
  }

  // Export data for backup
  exportData(): string {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    const data = {
      licenses: this.accessControl!.exportLicenses(),
      stats: this.getStorageStats(),
      exportTime: Date.now(),
      version: '1.0.0'
    };

    return JSON.stringify(data, null, 2);
  }

  // Import data from backup
  async importData(backupData: string): Promise<boolean> {
    if (!this.isInitialized()) {
      throw new Error('Storage system not initialized');
    }

    try {
      const data = JSON.parse(backupData);
      
      if (data.licenses) {
        const success = this.accessControl!.importLicenses(data.licenses);
        if (success) {
          console.log('Data imported successfully');
          return true;
        }
      }
      
      return false;
    } catch (error) {
      console.error('Failed to import data:', error);
      return false;
    }
  }

  // Get system health status
  getHealthStatus(): {
    status: 'healthy' | 'degraded' | 'unhealthy';
    issues: string[];
    lastCheck: number;
  } {
    const issues: string[] = [];
    
    if (!this.initialized) {
      issues.push('Storage system not initialized');
    }

    if (!this.githubStorage) {
      issues.push('GitHub storage not available');
    }

    if (!this.accessControl) {
      issues.push('Access control not available');
    }

    if (!this.contentManager) {
      issues.push('Content manager not available');
    }

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    
    if (issues.length > 0) {
      status = issues.length > 2 ? 'unhealthy' : 'degraded';
    }

    return {
      status,
      issues,
      lastCheck: Date.now()
    };
  }

  // Reset system (for testing)
  async reset(): Promise<void> {
    this.githubStorage = null;
    this.accessControl = null;
    this.contentManager = null;
    this.initialized = false;
    this.config = null;
    
    console.log('Storage system reset');
  }
}

// Create singleton instance
const storageIntegration = new StorageIntegration();

export default storageIntegration;

// Export individual managers for direct access if needed
export { GitHubStorageManager, AccessControlManager, ContentManager };