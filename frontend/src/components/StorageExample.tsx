// Example Component demonstrating Storage Integration
// Shows how to use the storage system in React components

import React, { useState, useEffect } from 'react';
import { useStorage, useAlbumUpload, useContentAccess } from '../hooks/useStorage';
import { AlbumData, TrackData } from '../utils/contentManager';

interface StorageExampleProps {
  userAddress: string;
  githubToken: string;
  fuegoRPC?: string;
}

const StorageExample: React.FC<StorageExampleProps> = ({
  userAddress,
  githubToken,
  fuegoRPC = 'https://fuego-rpc.usexfg.org'
}) => {
  // Initialize storage
  const storage = useStorage({
    githubToken,
    fuegoRPC,
    autoInitialize: true
  });

  // Album upload hook
  const {
    uploadAlbum,
    uploadProgress,
    isUploading,
    uploadError,
    resetUpload
  } = useAlbumUpload();

  // Content access hook
  const {
    accessContent,
    accessingContent,
    accessError,
    resetAccess
  } = useContentAccess(userAddress);

  // Component state
  const [selectedFiles, setSelectedFiles] = useState<FileList | null>(null);
  const [albumData, setAlbumData] = useState<AlbumData | null>(null);
  const [contentHash, setContentHash] = useState<string>('');
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [userLicenses, setUserLicenses] = useState<any[]>([]);

  // Load user licenses on mount
  useEffect(() => {
    if (storage.isInitialized) {
      const licenses = storage.getUserLicenses(userAddress);
      setUserLicenses(licenses);
    }
  }, [storage.isInitialized, userAddress, storage]);

  // Handle file selection
  const handleFileSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      setSelectedFiles(files);
    }
  };

  // Create album data from selected files
  const createAlbumData = async (): Promise<AlbumData> => {
    if (!selectedFiles || selectedFiles.length === 0) {
      throw new Error('No files selected');
    }

    const tracks: TrackData[] = [];
    let totalSize = 0;

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      totalSize += file.size;

      // Get audio duration (simplified)
      const duration = await getAudioDuration(file);

      const track: TrackData = {
        id: `track_${Date.now()}_${i}`,
        albumId: `album_${Date.now()}`,
        title: file.name.replace(/\.[^/.]+$/, ''), // Remove extension
        artist: 'Unknown Artist',
        file,
        duration,
        trackIndex: i,
        metadata: {
          title: file.name.replace(/\.[^/.]+$/, ''),
          artist: 'Unknown Artist',
          album: 'My Album',
          genre: 'Electronic',
          year: new Date().getFullYear(),
          duration,
          bitrate: 320,
          sampleRate: 44100,
          channels: 2
        }
      };

      tracks.push(track);
    }

    return {
      id: `album_${Date.now()}`,
      title: 'My Album',
      artist: 'Unknown Artist',
      artistAddress: userAddress,
      genre: 'Electronic',
      priceXFG: 1.0,
      tracks,
      totalSize,
      createdAt: Date.now()
    };
  };

  // Get audio duration (simplified)
  const getAudioDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      
      audio.addEventListener('loadedmetadata', () => {
        URL.revokeObjectURL(url);
        resolve(audio.duration);
      });
      
      audio.addEventListener('error', () => {
        URL.revokeObjectURL(url);
        resolve(0);
      });
      
      audio.src = url;
    });
  };

  // Handle album upload
  const handleUpload = async () => {
    try {
      const album = await createAlbumData();
      setAlbumData(album);
      
      await uploadAlbum(album, storage);
      console.log('Album uploaded successfully');
    } catch (error) {
      console.error('Upload failed:', error);
    }
  };

  // Handle content access
  const handleAccessContent = async () => {
    if (!contentHash) return;

    try {
      const content = await accessContent(contentHash, 'stream', storage);
      const blobUrl = storage.createAudioBlobUrl(content);
      setAudioUrl(blobUrl);
      console.log('Content accessed successfully');
    } catch (error) {
      console.error('Content access failed:', error);
    }
  };

  // Clean up audio URL
  const cleanupAudio = () => {
    if (audioUrl) {
      storage.cleanupBlobUrl(audioUrl);
      setAudioUrl('');
    }
  };

  // Handle cleanup
  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, [audioUrl]);

  if (!storage.isInitialized) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded">
          <p>Storage system is initializing...</p>
          {storage.isLoading && <p>Loading...</p>}
          {storage.error && <p>Error: {storage.error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <h1 className="text-3xl font-bold text-gray-900">Storage System Example</h1>

      {/* System Status */}
      <div className="bg-gray-100 p-4 rounded-lg">
        <h2 className="text-xl font-semibold mb-2">System Status</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p><strong>Status:</strong> {storage.health.status}</p>
            <p><strong>Initialized:</strong> {storage.isInitialized ? 'Yes' : 'No'}</p>
            <p><strong>Content:</strong> {storage.stats.content.totalContent}</p>
            <p><strong>Licenses:</strong> {storage.stats.access.totalLicenses}</p>
          </div>
          <div>
            <p><strong>Total Size:</strong> {(storage.stats.content.totalSize / 1024 / 1024).toFixed(2)} MB</p>
            <p><strong>Repositories:</strong> {storage.stats.content.repositories}</p>
            <p><strong>Revenue:</strong> {storage.stats.access.totalRevenue} XFG</p>
          </div>
        </div>
        {storage.health.issues.length > 0 && (
          <div className="mt-2">
            <p><strong>Issues:</strong></p>
            <ul className="list-disc list-inside text-red-600">
              {storage.health.issues.map((issue, index) => (
                <li key={index}>{issue}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* File Upload */}
      <div className="bg-white p-6 rounded-lg shadow">
        <h2 className="text-xl font-semibold mb-4">Upload Album</h2>
        
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Select Audio Files
            </label>
            <input
              type="file"
              multiple
              accept="audio/*"
              onChange={handleFileSelection}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />
          </div>

          {selectedFiles && (
            <div>
              <p className="text-sm text-gray-600">
                Selected {selectedFiles.length} files
              </p>
            </div>
          )}

          <button
            onClick={handleUpload}
            disabled={!selectedFiles || isUploading}
            className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {isUploading ? 'Uploading...' : 'Upload Album'}
          </button>

          {uploadProgress && (
            <div className="mt-4">
              <p className="text-sm text-gray-600">
                {uploadProgress.message} ({uploadProgress.progress}%)
              </p>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress.progress}%` }}
                />
              </div>
            </div>
          )}

          {uploadError && (
            <div className="mt-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
              {uploadError}
            </div>
          )}

          {albumData && (
            <div className="mt-4 p-3 bg-green-100 border border-green-400 text-green-700 rounded">
              Album "{albumData.title}" created with {albumData.tracks.length} tracks
            </div>
          )}
        </div>
      </div>

      {/* Content Access */}
      <div className="bg-white p-6 rounded-lg shadow">
        <h2 className="text-xl font-semibold mb-4">Access Content</h2>
        
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Content Hash
            </label>
            <input
              type="text"
              value={contentHash}
              onChange={(e) => setContentHash(e.target.value)}
              placeholder="Enter content hash..."
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            onClick={handleAccessContent}
            disabled={!contentHash || accessingContent}
            className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {accessingContent ? 'Accessing...' : 'Access Content'}
          </button>

          {accessError && (
            <div className="mt-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
              {accessError}
            </div>
          )}

          {audioUrl && (
            <div className="mt-4">
              <p className="text-sm text-gray-600 mb-2">Audio Player:</p>
              <audio controls src={audioUrl} className="w-full">
                Your browser does not support the audio element.
              </audio>
              <button
                onClick={cleanupAudio}
                className="mt-2 text-sm text-red-600 hover:text-red-800"
              >
                Clean up audio
              </button>
            </div>
          )}
        </div>
      </div>

      {/* User Licenses */}
      <div className="bg-white p-6 rounded-lg shadow">
        <h2 className="text-xl font-semibold mb-4">Your Licenses</h2>
        
        {userLicenses.length === 0 ? (
          <p className="text-gray-600">No licenses found</p>
        ) : (
          <div className="space-y-2">
            {userLicenses.map((license, index) => (
              <div key={index} className="p-3 bg-gray-50 rounded">
                <p><strong>License ID:</strong> {license.licenseId}</p>
                <p><strong>Artist:</strong> {license.artist}</p>
                <p><strong>Amount Paid:</strong> {license.amountPaid} XFG</p>
                <p><strong>Can Stream:</strong> {license.canStream ? 'Yes' : 'No'}</p>
                <p><strong>Can Download:</strong> {license.canDownload ? 'Yes' : 'No'}</p>
                <p><strong>Expires:</strong> {license.expiresAt ? new Date(license.expiresAt).toLocaleString() : 'Never'}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="bg-white p-6 rounded-lg shadow">
        <h2 className="text-xl font-semibold mb-4">System Actions</h2>
        
        <div className="space-x-4">
          <button
            onClick={() => storage.cleanup()}
            className="bg-yellow-500 text-white px-4 py-2 rounded hover:bg-yellow-600"
          >
            Cleanup
          </button>
          
          <button
            onClick={() => {
              const data = storage.exportData();
              console.log('Exported data:', data);
            }}
            className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600"
          >
            Export Data
          </button>
          
          <button
            onClick={resetUpload}
            className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
          >
            Reset Upload
          </button>
          
          <button
            onClick={resetAccess}
            className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
          >
            Reset Access
          </button>
        </div>
      </div>
    </div>
  );
};

export default StorageExample;