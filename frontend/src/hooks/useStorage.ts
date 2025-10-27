// React Hook for Storage Integration
// Provides easy access to storage functionality in React components

import { useState, useEffect, useCallback, useRef } from 'react';
import storageIntegration, { StorageStats, StorageConfig } from '../utils/storageIntegration';
import { AlbumData, TrackData, UploadProgress } from '../utils/contentManager';

export interface UseStorageReturn {
  // System state
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;
  stats: StorageStats;
  health: {
    status: 'healthy' | 'degraded' | 'unhealthy';
    issues: string[];
    lastCheck: number;
  };

  // Content operations
  uploadAlbum: (album: AlbumData, onProgress?: (progress: UploadProgress) => void) => Promise<void>;
  accessContent: (contentHash: string, userAddress: string, accessType?: 'stream' | 'download') => Promise<Uint8Array>;
  createLicense: (albumId: string, buyerAddress: string, artistAddress: string, txHash: string) => Promise<void>;
  verifyAccess: (contentHash: string, userAddress: string, accessType?: 'stream' | 'download') => Promise<boolean>;
  getContentMetadata: (contentHash: string) => Promise<any>;
  getUserLicenses: (userAddress: string) => any[];

  // Utility functions
  createAudioBlobUrl: (content: Uint8Array, mimeType?: string) => string;
  cleanupBlobUrl: (url: string) => void;
  cleanup: () => Promise<void>;
  exportData: () => string;
  importData: (backupData: string) => Promise<boolean>;
}

export const useStorage = (config?: StorageConfig): UseStorageReturn => {
  const [isInitialized, setIsInitialized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<StorageStats>({
    content: { totalContent: 0, totalSize: 0, repositories: 0 },
    access: { totalLicenses: 0, activeLicenses: 0, expiredLicenses: 0, totalRevenue: 0 },
    system: { initialized: false, lastUpdate: 0, version: '1.0.0' }
  });

  const initializedRef = useRef(false);

  // Initialize storage system
  const initializeStorage = useCallback(async (storageConfig: StorageConfig) => {
    if (initializedRef.current) return;

    setIsLoading(true);
    setError(null);

    try {
      await storageIntegration.initialize(storageConfig);
      setIsInitialized(true);
      initializedRef.current = true;
      console.log('Storage system initialized via hook');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Failed to initialize storage:', errorMessage);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Auto-initialize if config is provided
  useEffect(() => {
    if (config && !initializedRef.current) {
      initializeStorage(config);
    }
  }, [config, initializeStorage]);

  // Update stats periodically
  useEffect(() => {
    if (!isInitialized) return;

    const updateStats = () => {
      try {
        const newStats = storageIntegration.getStorageStats();
        setStats(newStats);
      } catch (err) {
        console.error('Failed to update stats:', err);
      }
    };

    // Update immediately
    updateStats();

    // Update every 30 seconds
    const interval = setInterval(updateStats, 30000);

    return () => clearInterval(interval);
  }, [isInitialized]);

  // Upload album
  const uploadAlbum = useCallback(async (
    album: AlbumData,
    onProgress?: (progress: UploadProgress) => void
  ) => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    setIsLoading(true);
    setError(null);

    try {
      await storageIntegration.uploadAlbum(album, onProgress);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Upload failed';
      setError(errorMessage);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [isInitialized]);

  // Access content
  const accessContent = useCallback(async (
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ) => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    try {
      return await storageIntegration.accessContent(contentHash, userAddress, accessType);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Access failed';
      setError(errorMessage);
      throw err;
    }
  }, [isInitialized]);

  // Create license
  const createLicense = useCallback(async (
    albumId: string,
    buyerAddress: string,
    artistAddress: string,
    txHash: string
  ) => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    try {
      await storageIntegration.createLicense(albumId, buyerAddress, artistAddress, txHash);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'License creation failed';
      setError(errorMessage);
      throw err;
    }
  }, [isInitialized]);

  // Verify access
  const verifyAccess = useCallback(async (
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ) => {
    if (!isInitialized) {
      return false;
    }

    try {
      return await storageIntegration.verifyAccess(contentHash, userAddress, accessType);
    } catch (err) {
      console.error('Access verification failed:', err);
      return false;
    }
  }, [isInitialized]);

  // Get content metadata
  const getContentMetadata = useCallback(async (contentHash: string) => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    try {
      return await storageIntegration.getContentMetadata(contentHash);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Metadata retrieval failed';
      setError(errorMessage);
      throw err;
    }
  }, [isInitialized]);

  // Get user licenses
  const getUserLicenses = useCallback((userAddress: string) => {
    if (!isInitialized) {
      return [];
    }

    try {
      return storageIntegration.getUserLicenses(userAddress);
    } catch (err) {
      console.error('Failed to get user licenses:', err);
      return [];
    }
  }, [isInitialized]);

  // Create audio blob URL
  const createAudioBlobUrl = useCallback((content: Uint8Array, mimeType: string = 'audio/mpeg') => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    return storageIntegration.createAudioBlobUrl(content, mimeType);
  }, [isInitialized]);

  // Clean up blob URL
  const cleanupBlobUrl = useCallback((url: string) => {
    storageIntegration.cleanupBlobUrl(url);
  }, []);

  // Cleanup
  const cleanup = useCallback(async () => {
    if (!isInitialized) return;

    try {
      await storageIntegration.cleanup();
    } catch (err) {
      console.error('Cleanup failed:', err);
    }
  }, [isInitialized]);

  // Export data
  const exportData = useCallback(() => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    return storageIntegration.exportData();
  }, [isInitialized]);

  // Import data
  const importData = useCallback(async (backupData: string) => {
    if (!isInitialized) {
      throw new Error('Storage system not initialized');
    }

    try {
      return await storageIntegration.importData(backupData);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Import failed';
      setError(errorMessage);
      return false;
    }
  }, [isInitialized]);

  // Get health status
  const health = storageIntegration.getHealthStatus();

  return {
    // System state
    isInitialized,
    isLoading,
    error,
    stats,
    health,

    // Content operations
    uploadAlbum,
    accessContent,
    createLicense,
    verifyAccess,
    getContentMetadata,
    getUserLicenses,

    // Utility functions
    createAudioBlobUrl,
    cleanupBlobUrl,
    cleanup,
    exportData,
    importData
  };
};

// Hook for album upload with progress tracking
export const useAlbumUpload = () => {
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const uploadAlbum = useCallback(async (
    album: AlbumData,
    storage: UseStorageReturn
  ) => {
    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(null);

    try {
      await storage.uploadAlbum(album, (progress) => {
        setUploadProgress(progress);
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Upload failed';
      setUploadError(errorMessage);
      throw error;
    } finally {
      setIsUploading(false);
    }
  }, []);

  const resetUpload = useCallback(() => {
    setUploadProgress(null);
    setUploadError(null);
    setIsUploading(false);
  }, []);

  return {
    uploadAlbum,
    uploadProgress,
    isUploading,
    uploadError,
    resetUpload
  };
};

// Hook for content access
export const useContentAccess = (userAddress: string) => {
  const [accessingContent, setAccessingContent] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const accessContent = useCallback(async (
    contentHash: string,
    accessType: 'stream' | 'download' = 'stream',
    storage: UseStorageReturn
  ) => {
    setAccessingContent(true);
    setAccessError(null);

    try {
      const content = await storage.accessContent(contentHash, userAddress, accessType);
      return content;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Access failed';
      setAccessError(errorMessage);
      throw error;
    } finally {
      setAccessingContent(false);
    }
  }, [userAddress]);

  const resetAccess = useCallback(() => {
    setAccessError(null);
    setAccessingContent(false);
  }, []);

  return {
    accessContent,
    accessingContent,
    accessError,
    resetAccess
  };
};

export default useStorage;