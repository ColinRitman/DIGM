# Public Hosted File Storage Architecture
## GitHub Repositories + Listen Rights System for DIGM Platform

---

## 🎯 **Architecture Overview**

The DIGM platform implements a hybrid public file storage system combining:
- **GitHub Repositories**: Public hosting for encrypted audio files and metadata
- **Listen Rights System**: Blockchain-based access control and licensing
- **Content Addressing**: SHA256-based immutable content references
- **Multi-Repo Strategy**: Scalable organization across multiple repositories

---

## 🏗️ **Core Components**

### **1. Repository Structure**
```typescript
const repositoryStructure = {
  // Main platform repository
  "usexfg/digm-platform": {
    purpose: "Core platform, frontend, and integration services",
    contents: [
      "React frontend application",
      "Storage integration services",
      "Listen rights verification",
      "Content addressing system",
      "API endpoints"
    ],
    size: "~500MB",
    updates: "Frequent (daily/weekly)"
  },

  // Audio content repositories (split by size)
  "usexfg/digm-audio-{n}": {
    purpose: "Encrypted audio files and metadata",
    contents: [
      "encrypted-albums/",
      "cover-art/",
      "metadata/",
      "content-hashes/",
      "listen-rights/"
    ],
    size: "~4GB per repo (3-4 albums)",
    updates: "Regular (new albums)"
  },

  // Listen rights repository
  "usexfg/digm-listen-rights": {
    purpose: "Blockchain-based access control and licensing",
    contents: [
      "license-verification/",
      "access-tokens/",
      "rights-registry/",
      "payment-proofs/"
    ],
    size: "~100MB",
    updates: "Real-time (per transaction)"
  }
};
```

### **2. Content Addressing System**
```typescript
interface ContentAddress {
  // Immutable content references
  contentHash: string;        // SHA256 of encrypted file
  repository: string;         // GitHub repository name
  path: string;              // File path in repository
  commitHash: string;        // Git commit hash
  
  // Metadata
  albumId: string;
  trackIndex: number;
  fileSize: number;
  encryptedSize: number;
  
  // Access control
  listenRights: ListenRights;
  encryptionKey: string;     // Encrypted with user's public key
}

interface ListenRights {
  // License information
  licenseId: string;
  buyer: string;             // XFG address
  artist: string;            // XFG address
  amountPaid: number;        // XFG amount
  timestamp: number;
  txHash: string;            // Fuego transaction hash
  
  // Access permissions
  canStream: boolean;
  canDownload: boolean;
  canShare: boolean;
  expiresAt?: number;        // Optional expiration
  
  // Content access
  decryptionKey: string;     // Encrypted with buyer's key
  accessToken: string;       // JWT for API access
}
```

---

## 🔐 **Listen Rights System**

### **1. License Creation Process**
```typescript
class ListenRightsManager {
  // Create license for album purchase
  async createLicense(
    albumId: string,
    buyerAddress: string,
    artistAddress: string,
    amountXFG: number
  ): Promise<ListenRights> {
    // 1. Verify payment on Fuego blockchain
    const paymentTx = await this.verifyPayment(buyerAddress, amountXFG);
    
    // 2. Generate access token
    const accessToken = await this.generateAccessToken(buyerAddress, albumId);
    
    // 3. Encrypt decryption key with buyer's public key
    const decryptionKey = await this.encryptDecryptionKey(
      albumId, 
      buyerAddress
    );
    
    // 4. Create license record
    const license: ListenRights = {
      licenseId: this.generateLicenseId(),
      buyer: buyerAddress,
      artist: artistAddress,
      amountPaid: amountXFG,
      timestamp: Date.now(),
      txHash: paymentTx.hash,
      canStream: true,
      canDownload: true,
      canShare: false,
      decryptionKey,
      accessToken
    };
    
    // 5. Store in listen rights repository
    await this.storeLicense(license);
    
    return license;
  }
  
  // Verify user's access to content
  async verifyAccess(
    contentHash: string,
    userAddress: string
  ): Promise<boolean> {
    // 1. Get content metadata
    const content = await this.getContentMetadata(contentHash);
    
    // 2. Check for valid license
    const license = await this.getValidLicense(
      content.albumId, 
      userAddress
    );
    
    // 3. Verify license hasn't expired
    if (license?.expiresAt && license.expiresAt < Date.now()) {
      return false;
    }
    
    return !!license;
  }
}
```

### **2. Content Access Flow**
```typescript
class ContentAccessManager {
  // Get content with access verification
  async getContent(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download'
  ): Promise<ContentAccessResult> {
    // 1. Verify listen rights
    const hasAccess = await this.listenRightsManager.verifyAccess(
      contentHash, 
      userAddress
    );
    
    if (!hasAccess) {
      throw new Error('Access denied: No valid license found');
    }
    
    // 2. Get content from GitHub repository
    const content = await this.getContentFromGitHub(contentHash);
    
    // 3. Decrypt content for authorized user
    const decryptedContent = await this.decryptContent(
      content, 
      userAddress
    );
    
    // 4. Return appropriate access level
    return {
      content: decryptedContent,
      accessType,
      expiresAt: content.license?.expiresAt,
      canDownload: content.license?.canDownload || false
    };
  }
}
```

---

## 📁 **GitHub Repository Integration**

### **1. Repository Management**
```typescript
class GitHubRepositoryManager {
  private github: Octokit;
  private repositories: Map<string, RepositoryConfig>;
  
  constructor(githubToken: string) {
    this.github = new Octokit({ auth: githubToken });
    this.repositories = new Map();
  }
  
  // Upload content to appropriate repository
  async uploadContent(
    content: EncryptedContent,
    metadata: ContentMetadata
  ): Promise<ContentAddress> {
    // 1. Determine target repository
    const repoName = await this.selectRepository(content.size);
    
    // 2. Upload encrypted file
    const uploadResult = await this.uploadFile(
      repoName,
      content.encryptedData,
      content.filePath
    );
    
    // 3. Upload metadata
    await this.uploadMetadata(
      repoName,
      metadata,
      content.metadataPath
    );
    
    // 4. Create content address
    const contentAddress: ContentAddress = {
      contentHash: content.hash,
      repository: repoName,
      path: content.filePath,
      commitHash: uploadResult.commitHash,
      albumId: metadata.albumId,
      trackIndex: metadata.trackIndex,
      fileSize: content.originalSize,
      encryptedSize: content.encryptedSize,
      listenRights: metadata.listenRights,
      encryptionKey: content.encryptionKey
    };
    
    // 5. Update content registry
    await this.updateContentRegistry(contentAddress);
    
    return contentAddress;
  }
  
  // Select repository based on size and current usage
  private async selectRepository(size: number): Promise<string> {
    const repos = await this.getAvailableRepositories();
    
    // Find repository with enough space
    for (const repo of repos) {
      const usage = await this.getRepositoryUsage(repo.name);
      if (usage + size < repo.maxSize) {
        return repo.name;
      }
    }
    
    // Create new repository if needed
    return await this.createNewRepository();
  }
}
```

### **2. Content Retrieval**
```typescript
class ContentRetrievalManager {
  // Get content from GitHub repository
  async getContentFromGitHub(contentHash: string): Promise<EncryptedContent> {
    // 1. Get content address from registry
    const contentAddress = await this.getContentAddress(contentHash);
    
    // 2. Fetch encrypted content from GitHub
    const response = await this.github.repos.getContent({
      owner: 'usexfg',
      repo: contentAddress.repository,
      path: contentAddress.path
    });
    
    // 3. Decode base64 content
    const encryptedData = Buffer.from(
      response.data.content, 
      'base64'
    );
    
    // 4. Verify content hash
    const actualHash = await this.calculateHash(encryptedData);
    if (actualHash !== contentHash) {
      throw new Error('Content hash mismatch - possible corruption');
    }
    
    return {
      hash: contentHash,
      encryptedData,
      originalSize: contentAddress.fileSize,
      encryptedSize: contentAddress.encryptedSize,
      encryptionKey: contentAddress.encryptionKey
    };
  }
}
```

---

## 🔄 **Content Lifecycle Management**

### **1. Upload Process**
```typescript
class ContentUploadManager {
  async uploadAlbum(album: AlbumData): Promise<UploadResult> {
    const results: TrackUploadResult[] = [];
    
    for (const track of album.tracks) {
      // 1. Encrypt audio file
      const encryptedTrack = await this.encryptTrack(track);
      
      // 2. Upload to GitHub repository
      const contentAddress = await this.githubManager.uploadContent(
        encryptedTrack,
        track.metadata
      );
      
      // 3. Create listen rights entry
      const listenRights = await this.listenRightsManager.createInitialRights(
        track.albumId,
        track.artistAddress
      );
      
      results.push({
        trackId: track.id,
        contentAddress,
        listenRights,
        status: 'uploaded'
      });
    }
    
    return {
      albumId: album.id,
      tracks: results,
      totalSize: album.totalSize,
      uploadTime: Date.now()
    };
  }
}
```

### **2. Access Control Integration**
```typescript
class AccessControlIntegration {
  // Middleware for content access
  async validateContentAccess(
    contentHash: string,
    userAddress: string,
    requestType: 'stream' | 'download'
  ): Promise<AccessValidationResult> {
    // 1. Check listen rights
    const hasRights = await this.listenRightsManager.verifyAccess(
      contentHash,
      userAddress
    );
    
    if (!hasRights) {
      return {
        allowed: false,
        reason: 'No valid license found',
        action: 'purchase_required'
      };
    }
    
    // 2. Check access type permissions
    const license = await this.listenRightsManager.getLicense(
      contentHash,
      userAddress
    );
    
    if (requestType === 'download' && !license.canDownload) {
      return {
        allowed: false,
        reason: 'Download not permitted by license',
        action: 'upgrade_license'
      };
    }
    
    // 3. Check expiration
    if (license.expiresAt && license.expiresAt < Date.now()) {
      return {
        allowed: false,
        reason: 'License has expired',
        action: 'renew_license'
      };
    }
    
    return {
      allowed: true,
      license,
      accessToken: license.accessToken
    };
  }
}
```

---

## 🚀 **Implementation Strategy**

### **Phase 1: Core Infrastructure (Week 1-2)**
- [ ] Set up GitHub repositories
- [ ] Implement content addressing system
- [ ] Create listen rights manager
- [ ] Build content encryption/decryption

### **Phase 2: Integration (Week 3-4)**
- [ ] Integrate with Fuego blockchain
- [ ] Implement access control middleware
- [ ] Build content upload/download APIs
- [ ] Create frontend integration

### **Phase 3: Optimization (Week 5-6)**
- [ ] Implement caching strategies
- [ ] Add content compression
- [ ] Build monitoring and analytics
- [ ] Optimize for scalability

---

## 💡 **Key Benefits**

### **1. Decentralized Storage**
- **Public Repositories**: Content stored in public GitHub repositories
- **Immutable References**: SHA256-based content addressing
- **Version Control**: Git-based versioning and history
- **Global Distribution**: GitHub's global CDN

### **2. Blockchain-Based Access Control**
- **Listen Rights**: Blockchain-verified licensing
- **Payment Integration**: Direct XFG payment verification
- **Immutable Records**: Tamper-proof license registry
- **Decentralized Verification**: No central authority required

### **3. Scalable Architecture**
- **Multi-Repository**: Split content across multiple repositories
- **Content Addressing**: Efficient content discovery and retrieval
- **Caching**: GitHub's built-in caching and CDN
- **Cost Effective**: Free public repository hosting

### **4. Security & Privacy**
- **Encrypted Content**: All audio files encrypted before storage
- **Key Management**: User-specific decryption keys
- **Access Control**: Blockchain-based permission system
- **Audit Trail**: Complete transaction history

---

## 🔧 **Technical Specifications**

### **Repository Limits & Management**
```typescript
const repositoryLimits = {
  // GitHub repository limits
  maxFileSize: "100MB per file",
  maxRepoSize: "5GB per repository",
  maxFiles: "1000 files per repository",
  
  // Content organization
  albumsPerRepo: 3,           // 3-4 albums per repository
  maxAlbumSize: "1.5GB",      // Maximum album size
  maxTrackSize: "100MB",      // Maximum track size
  
  // Repository naming
  namingPattern: "digm-audio-{number}",
  totalRepos: "Unlimited",    // Can create unlimited repositories
  cost: "Free"                // Public repositories are free
};
```

### **Content Encryption**
```typescript
const encryptionSpecs = {
  algorithm: "AES-256-GCM",
  keyDerivation: "PBKDF2",
  iterations: 100000,
  saltLength: 32,
  ivLength: 12,
  
  // Key management
  keyEncryption: "RSA-OAEP",
  keySize: 2048,
  keyStorage: "Encrypted in listen rights"
};
```

This architecture provides a robust, scalable, and cost-effective solution for public file storage with blockchain-based access control, leveraging GitHub's infrastructure while maintaining decentralization and security principles.

---

**Next Steps**: Implement the core infrastructure components and begin integration with the existing DIGM platform.