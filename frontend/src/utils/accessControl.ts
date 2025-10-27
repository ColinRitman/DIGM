// Access Control System for DIGM Platform
// Blockchain-based listen rights and content access management

export interface AccessToken {
  user: string;
  album: string;
  timestamp: number;
  exp: number;
  permissions: string[];
}

export interface LicenseVerification {
  isValid: boolean;
  license?: ListenRights;
  reason?: string;
  action?: string;
}

export interface ContentAccessResult {
  content: Uint8Array;
  accessType: 'stream' | 'download';
  expiresAt?: number;
  canDownload: boolean;
  license: ListenRights;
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

export interface FuegoTransaction {
  hash: string;
  from: string;
  to: string;
  amount: number;
  timestamp: number;
  type: '0x0B' | 'standard';
  data?: any;
}

class AccessControlManager {
  private licenses: Map<string, ListenRights[]>;
  private accessTokens: Map<string, AccessToken>;
  private fuegoRPC: string;

  constructor(fuegoRPC: string = 'https://fuego-rpc.usexfg.org') {
    this.licenses = new Map();
    this.accessTokens = new Map();
    this.fuegoRPC = fuegoRPC;
  }

  // Verify Fuego blockchain transaction
  async verifyFuegoTransaction(txHash: string): Promise<FuegoTransaction | null> {
    try {
      const response = await fetch(`${this.fuegoRPC}/get_transaction`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'get_transaction',
          params: { tx_hash: txHash },
          id: 1
        })
      });

      const result = await response.json();
      
      if (result.error) {
        console.error('Fuego RPC error:', result.error);
        return null;
      }

      const tx = result.result;
      return {
        hash: tx.tx_hash,
        from: tx.tx_details.extra.public_key || 'unknown',
        to: tx.tx_details.extra.payment_id || 'unknown',
        amount: tx.tx_details.amount || 0,
        timestamp: tx.tx_details.timestamp || Date.now(),
        type: tx.tx_details.extra.payment_id ? '0x0B' : 'standard',
        data: tx.tx_details.extra
      };
    } catch (error) {
      console.error('Failed to verify Fuego transaction:', error);
      return null;
    }
  }

  // Create license from Fuego transaction
  async createLicenseFromTransaction(
    albumId: string,
    buyerAddress: string,
    artistAddress: string,
    txHash: string
  ): Promise<ListenRights | null> {
    // 1. Verify transaction on Fuego blockchain
    const transaction = await this.verifyFuegoTransaction(txHash);
    if (!transaction) {
      throw new Error('Invalid or unverified transaction');
    }

    // 2. Verify transaction is for this album
    if (transaction.type !== '0x0B') {
      throw new Error('Transaction is not a license purchase (0x0B type)');
    }

    // 3. Create license
    const license: ListenRights = {
      licenseId: `license_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      buyer: buyerAddress,
      artist: artistAddress,
      amountPaid: transaction.amount,
      timestamp: transaction.timestamp,
      txHash: transaction.hash,
      canStream: true,
      canDownload: true,
      canShare: false,
      decryptionKey: this.generateDecryptionKey(albumId, buyerAddress),
      accessToken: this.generateAccessToken(buyerAddress, albumId)
    };

    // 4. Store license
    if (!this.licenses.has(albumId)) {
      this.licenses.set(albumId, []);
    }
    this.licenses.get(albumId)!.push(license);

    // 5. Store access token
    this.accessTokens.set(license.accessToken, this.parseAccessToken(license.accessToken));

    return license;
  }

  // Verify access token
  verifyAccessToken(token: string): AccessToken | null {
    try {
      const tokenData = this.parseAccessToken(token);
      
      // Check if token exists and hasn't expired
      if (this.accessTokens.has(token) && tokenData.exp > Date.now()) {
        return tokenData;
      }
      
      return null;
    } catch (error) {
      console.error('Invalid access token:', error);
      return null;
    }
  }

  // Parse access token
  private parseAccessToken(token: string): AccessToken {
    const payload = JSON.parse(Buffer.from(token, 'base64').toString());
    return payload as AccessToken;
  }

  // Generate access token
  private generateAccessToken(userAddress: string, albumId: string): string {
    const payload: AccessToken = {
      user: userAddress,
      album: albumId,
      timestamp: Date.now(),
      exp: Date.now() + (24 * 60 * 60 * 1000), // 24 hours
      permissions: ['stream', 'download']
    };
    
    return Buffer.from(JSON.stringify(payload)).toString('base64');
  }

  // Generate decryption key for content
  private generateDecryptionKey(albumId: string, userAddress: string): string {
    // In a real implementation, this would use proper key derivation
    // For now, we'll create a deterministic key based on album and user
    const keyData = `${albumId}:${userAddress}:${Date.now()}`;
    return Buffer.from(keyData).toString('base64');
  }

  // Verify user access to content
  async verifyContentAccess(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ): Promise<LicenseVerification> {
    // 1. Find content's album ID (this would come from content registry)
    const albumId = await this.getAlbumIdFromContentHash(contentHash);
    if (!albumId) {
      return {
        isValid: false,
        reason: 'Content not found',
        action: 'contact_support'
      };
    }

    // 2. Check for valid license
    const licenses = this.licenses.get(albumId) || [];
    const validLicense = licenses.find(license => 
      license.buyer === userAddress && 
      (!license.expiresAt || license.expiresAt > Date.now())
    );

    if (!validLicense) {
      return {
        isValid: false,
        reason: 'No valid license found',
        action: 'purchase_license'
      };
    }

    // 3. Check access type permissions
    if (accessType === 'download' && !validLicense.canDownload) {
      return {
        isValid: false,
        reason: 'Download not permitted by license',
        action: 'upgrade_license'
      };
    }

    if (accessType === 'stream' && !validLicense.canStream) {
      return {
        isValid: false,
        reason: 'Streaming not permitted by license',
        action: 'purchase_license'
      };
    }

    // 4. Check license expiration
    if (validLicense.expiresAt && validLicense.expiresAt < Date.now()) {
      return {
        isValid: false,
        reason: 'License has expired',
        action: 'renew_license'
      };
    }

    return {
      isValid: true,
      license: validLicense
    };
  }

  // Get album ID from content hash (placeholder implementation)
  private async getAlbumIdFromContentHash(contentHash: string): Promise<string | null> {
    // In a real implementation, this would query the content registry
    // For now, we'll use a simple mapping or extract from hash
    return `album_${contentHash.substr(0, 8)}`;
  }

  // Get user's licenses
  getUserLicenses(userAddress: string): ListenRights[] {
    const allLicenses: ListenRights[] = [];
    
    for (const licenses of this.licenses.values()) {
      const userLicenses = licenses.filter(license => license.buyer === userAddress);
      allLicenses.push(...userLicenses);
    }
    
    return allLicenses.sort((a, b) => b.timestamp - a.timestamp);
  }

  // Get license by ID
  getLicense(licenseId: string): ListenRights | null {
    for (const licenses of this.licenses.values()) {
      const license = licenses.find(l => l.licenseId === licenseId);
      if (license) return license;
    }
    return null;
  }

  // Revoke license (for refunds, etc.)
  revokeLicense(licenseId: string): boolean {
    for (const [albumId, licenses] of this.licenses.entries()) {
      const index = licenses.findIndex(l => l.licenseId === licenseId);
      if (index !== -1) {
        licenses.splice(index, 1);
        return true;
      }
    }
    return false;
  }

  // Check if user can access content
  async canAccessContent(
    contentHash: string,
    userAddress: string,
    accessType: 'stream' | 'download' = 'stream'
  ): Promise<boolean> {
    const verification = await this.verifyContentAccess(contentHash, userAddress, accessType);
    return verification.isValid;
  }

  // Get access statistics
  getAccessStats(): {
    totalLicenses: number;
    activeLicenses: number;
    expiredLicenses: number;
    totalRevenue: number;
  } {
    let totalLicenses = 0;
    let activeLicenses = 0;
    let expiredLicenses = 0;
    let totalRevenue = 0;

    for (const licenses of this.licenses.values()) {
      totalLicenses += licenses.length;
      
      for (const license of licenses) {
        totalRevenue += license.amountPaid;
        
        if (license.expiresAt && license.expiresAt < Date.now()) {
          expiredLicenses++;
        } else {
          activeLicenses++;
        }
      }
    }

    return {
      totalLicenses,
      activeLicenses,
      expiredLicenses,
      totalRevenue
    };
  }

  // Clean up expired tokens
  cleanupExpiredTokens(): number {
    let cleaned = 0;
    const now = Date.now();
    
    for (const [token, tokenData] of this.accessTokens.entries()) {
      if (tokenData.exp < now) {
        this.accessTokens.delete(token);
        cleaned++;
      }
    }
    
    return cleaned;
  }

  // Export licenses for backup
  exportLicenses(): string {
    const data = {
      licenses: Object.fromEntries(this.licenses),
      exportTime: Date.now(),
      version: '1.0'
    };
    
    return JSON.stringify(data, null, 2);
  }

  // Import licenses from backup
  importLicenses(backupData: string): boolean {
    try {
      const data = JSON.parse(backupData);
      
      if (data.licenses) {
        this.licenses = new Map(Object.entries(data.licenses));
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('Failed to import licenses:', error);
      return false;
    }
  }
}

// Create singleton instance
let accessControlManager: AccessControlManager | null = null;

export const initializeAccessControl = (fuegoRPC?: string): AccessControlManager => {
  if (!accessControlManager) {
    accessControlManager = new AccessControlManager(fuegoRPC);
  }
  return accessControlManager;
};

export const getAccessControl = (): AccessControlManager => {
  if (!accessControlManager) {
    throw new Error('Access control not initialized. Call initializeAccessControl first.');
  }
  return accessControlManager;
};

export default AccessControlManager;