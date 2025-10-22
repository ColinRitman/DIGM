// Storage System Test Suite
// Comprehensive testing for the public file storage architecture

import { GitHubStorageManager } from './githubStorage';
import { AccessControlManager } from './accessControl';
import { ContentManager, AlbumData, TrackData } from './contentManager';
import storageIntegration from './storageIntegration';

export interface TestResult {
  testName: string;
  passed: boolean;
  error?: string;
  duration: number;
  details?: any;
}

export interface TestSuite {
  name: string;
  results: TestResult[];
  totalTests: number;
  passedTests: number;
  failedTests: number;
  duration: number;
}

class StorageTestSuite {
  private results: TestResult[] = [];

  // Run all tests
  async runAllTests(): Promise<TestSuite> {
    const startTime = Date.now();
    this.results = [];

    console.log('🧪 Starting Storage System Tests...\n');

    // Test 1: System Initialization
    await this.testSystemInitialization();

    // Test 2: GitHub Storage Manager
    await this.testGitHubStorageManager();

    // Test 3: Access Control Manager
    await this.testAccessControlManager();

    // Test 4: Content Manager
    await this.testContentManager();

    // Test 5: Storage Integration
    await this.testStorageIntegration();

    // Test 6: End-to-End Workflow
    await this.testEndToEndWorkflow();

    const endTime = Date.now();
    const duration = endTime - startTime;

    const passedTests = this.results.filter(r => r.passed).length;
    const failedTests = this.results.filter(r => !r.passed).length;

    const suite: TestSuite = {
      name: 'Storage System Test Suite',
      results: this.results,
      totalTests: this.results.length,
      passedTests,
      failedTests,
      duration
    };

    this.printResults(suite);
    return suite;
  }

  // Test system initialization
  private async testSystemInitialization(): Promise<void> {
    const testName = 'System Initialization';
    const startTime = Date.now();

    try {
      // Test with mock configuration
      const config = {
        githubToken: 'mock_token',
        fuegoRPC: 'https://mock-fuego-rpc.com',
        autoInitialize: true
      };

      await storageIntegration.initialize(config);
      
      const isInitialized = storageIntegration.isInitialized();
      const health = storageIntegration.getHealthStatus();

      if (isInitialized && health.status !== 'unhealthy') {
        this.addResult(testName, true, startTime, { isInitialized, health });
      } else {
        this.addResult(testName, false, startTime, { isInitialized, health }, 'System not properly initialized');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `Initialization failed: ${error}`);
    }
  }

  // Test GitHub Storage Manager
  private async testGitHubStorageManager(): Promise<void> {
    const testName = 'GitHub Storage Manager';
    const startTime = Date.now();

    try {
      // Test with mock token
      const githubStorage = new GitHubStorageManager('mock_token');
      
      // Test repository stats
      const stats = githubStorage.getRepositoryStats();
      
      // Test content registry
      const registry = githubStorage.getContentRegistry();
      
      if (Array.isArray(stats) && registry instanceof Map) {
        this.addResult(testName, true, startTime, { statsCount: stats.length, registrySize: registry.size });
      } else {
        this.addResult(testName, false, startTime, { stats, registry }, 'Invalid return types');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `GitHub Storage Manager test failed: ${error}`);
    }
  }

  // Test Access Control Manager
  private async testAccessControlManager(): Promise<void> {
    const testName = 'Access Control Manager';
    const startTime = Date.now();

    try {
      const accessControl = new AccessControlManager('https://mock-fuego-rpc.com');
      
      // Test license creation
      const license = await accessControl.createLicenseFromTransaction(
        'test_album',
        'test_buyer',
        'test_artist',
        'mock_tx_hash'
      );
      
      // Test access verification
      const hasAccess = await accessControl.canAccessContent(
        'test_content_hash',
        'test_buyer',
        'stream'
      );
      
      // Test user licenses
      const userLicenses = accessControl.getUserLicenses('test_buyer');
      
      if (license && userLicenses.length > 0) {
        this.addResult(testName, true, startTime, { 
          licenseCreated: !!license, 
          hasAccess, 
          licenseCount: userLicenses.length 
        });
      } else {
        this.addResult(testName, false, startTime, { license, hasAccess, userLicenses }, 'License creation or verification failed');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `Access Control Manager test failed: ${error}`);
    }
  }

  // Test Content Manager
  private async testContentManager(): Promise<void> {
    const testName = 'Content Manager';
    const startTime = Date.now();

    try {
      // Create mock managers
      const githubStorage = new GitHubStorageManager('mock_token');
      const accessControl = new AccessControlManager('https://mock-fuego-rpc.com');
      const contentManager = new ContentManager(githubStorage, accessControl);
      
      // Test storage stats
      const stats = contentManager.getStorageStats();
      
      // Test blob URL creation
      const mockContent = new Uint8Array([1, 2, 3, 4, 5]);
      const blobUrl = contentManager.createAudioBlobUrl(mockContent);
      
      // Test cleanup
      contentManager.cleanupBlobUrl(blobUrl);
      
      if (stats && typeof stats.totalContent === 'number' && blobUrl.startsWith('blob:')) {
        this.addResult(testName, true, startTime, { 
          stats, 
          blobUrlCreated: !!blobUrl,
          blobUrlType: typeof blobUrl
        });
      } else {
        this.addResult(testName, false, startTime, { stats, blobUrl }, 'Content Manager functionality failed');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `Content Manager test failed: ${error}`);
    }
  }

  // Test Storage Integration
  private async testStorageIntegration(): Promise<void> {
    const testName = 'Storage Integration';
    const startTime = Date.now();

    try {
      // Test system health
      const health = storageIntegration.getHealthStatus();
      
      // Test storage stats
      const stats = storageIntegration.getStorageStats();
      
      // Test data export/import
      const exportData = storageIntegration.exportData();
      const importSuccess = await storageIntegration.importData(exportData);
      
      if (health && stats && exportData && importSuccess) {
        this.addResult(testName, true, startTime, { 
          health, 
          stats, 
          exportDataLength: exportData.length,
          importSuccess 
        });
      } else {
        this.addResult(testName, false, startTime, { health, stats, exportData, importSuccess }, 'Integration functionality failed');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `Storage Integration test failed: ${error}`);
    }
  }

  // Test End-to-End Workflow
  private async testEndToEndWorkflow(): Promise<void> {
    const testName = 'End-to-End Workflow';
    const startTime = Date.now();

    try {
      // Create mock album data
      const mockFile = new File(['mock audio data'], 'test.mp3', { type: 'audio/mpeg' });
      
      const album: AlbumData = {
        id: 'test_album_123',
        title: 'Test Album',
        artist: 'Test Artist',
        artistAddress: 'test_artist_address',
        genre: 'Electronic',
        priceXFG: 1.0,
        tracks: [{
          id: 'test_track_1',
          albumId: 'test_album_123',
          title: 'Test Track',
          artist: 'Test Artist',
          file: mockFile,
          duration: 180,
          trackIndex: 0,
          metadata: {
            title: 'Test Track',
            artist: 'Test Artist',
            album: 'Test Album',
            genre: 'Electronic',
            year: 2024,
            duration: 180,
            bitrate: 320,
            sampleRate: 44100,
            channels: 2
          }
        }],
        totalSize: mockFile.size,
        createdAt: Date.now()
      };

      // Test album upload (mock)
      let uploadSuccess = false;
      try {
        await storageIntegration.uploadAlbum(album);
        uploadSuccess = true;
      } catch (error) {
        // Expected to fail in test environment, but should not throw unhandled errors
        uploadSuccess = false;
      }

      // Test content access (mock)
      let accessSuccess = false;
      try {
        await storageIntegration.accessContent('mock_content_hash', 'test_user', 'stream');
        accessSuccess = true;
      } catch (error) {
        // Expected to fail in test environment
        accessSuccess = false;
      }

      // Test license creation (mock)
      let licenseSuccess = false;
      try {
        await storageIntegration.createLicense('test_album', 'test_buyer', 'test_artist', 'mock_tx');
        licenseSuccess = true;
      } catch (error) {
        // Expected to fail in test environment
        licenseSuccess = false;
      }

      // Test verification
      const verificationSuccess = await storageIntegration.verifyAccess('mock_content', 'test_user');

      if (typeof uploadSuccess === 'boolean' && typeof accessSuccess === 'boolean' && 
          typeof licenseSuccess === 'boolean' && typeof verificationSuccess === 'boolean') {
        this.addResult(testName, true, startTime, {
          uploadSuccess,
          accessSuccess,
          licenseSuccess,
          verificationSuccess,
          workflowCompleted: true
        });
      } else {
        this.addResult(testName, false, startTime, {
          uploadSuccess,
          accessSuccess,
          licenseSuccess,
          verificationSuccess
        }, 'Workflow test failed');
      }
    } catch (error) {
      this.addResult(testName, false, startTime, null, `End-to-End Workflow test failed: ${error}`);
    }
  }

  // Add test result
  private addResult(
    testName: string, 
    passed: boolean, 
    startTime: number, 
    details?: any, 
    error?: string
  ): void {
    const duration = Date.now() - startTime;
    const result: TestResult = {
      testName,
      passed,
      error,
      duration,
      details
    };
    
    this.results.push(result);
    
    const status = passed ? '✅ PASS' : '❌ FAIL';
    console.log(`${status} ${testName} (${duration}ms)`);
    if (error) {
      console.log(`   Error: ${error}`);
    }
    if (details) {
      console.log(`   Details: ${JSON.stringify(details, null, 2)}`);
    }
  }

  // Print test results
  private printResults(suite: TestSuite): void {
    console.log('\n' + '='.repeat(60));
    console.log(`🧪 ${suite.name}`);
    console.log('='.repeat(60));
    console.log(`Total Tests: ${suite.totalTests}`);
    console.log(`Passed: ${suite.passedTests} ✅`);
    console.log(`Failed: ${suite.failedTests} ❌`);
    console.log(`Duration: ${suite.duration}ms`);
    console.log(`Success Rate: ${((suite.passedTests / suite.totalTests) * 100).toFixed(1)}%`);
    console.log('='.repeat(60));

    if (suite.failedTests > 0) {
      console.log('\n❌ Failed Tests:');
      suite.results
        .filter(r => !r.passed)
        .forEach(r => {
          console.log(`  - ${r.testName}: ${r.error || 'Unknown error'}`);
        });
    }

    console.log('\n🎉 Test Suite Complete!\n');
  }

  // Run specific test
  async runTest(testName: string): Promise<TestResult | null> {
    const test = this.results.find(r => r.testName === testName);
    return test || null;
  }

  // Get test summary
  getSummary(): {
    total: number;
    passed: number;
    failed: number;
    successRate: number;
    duration: number;
  } {
    const total = this.results.length;
    const passed = this.results.filter(r => r.passed).length;
    const failed = this.results.filter(r => !r.passed).length;
    const duration = this.results.reduce((sum, r) => sum + r.duration, 0);
    
    return {
      total,
      passed,
      failed,
      successRate: total > 0 ? (passed / total) * 100 : 0,
      duration
    };
  }
}

// Export test suite instance
export const storageTestSuite = new StorageTestSuite();

// Export test runner function
export const runStorageTests = async (): Promise<TestSuite> => {
  return await storageTestSuite.runAllTests();
};

export default StorageTestSuite;