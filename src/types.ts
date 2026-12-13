export type Language = 'ar' | 'en';

export type MainTab = 'home' | 'files' | 'tools' | 'me';

export type WorkspaceView =
  | MainTab
  | 'capture'
  | 'batch-review'
  | 'edit'
  | 'card-a4'
  | 'export'
  | 'ocr'
  | 'qr'
  | 'sync-settings';

export type AppTab = WorkspaceView;

export type CaptureMode =
  | 'single'
  | 'batch'
  | 'id-card'
  | 'whiteboard'
  | 'smart-erase'
  | 'signature'
  | 'to-word'
  | 'ocr'
  | 'timestamp'
  | 'to-excel'
  | 'qr';

export type FilterPreset = 'pure_original' | 'original' | 'enhanced_color' | 'grayscale' | 'bw_contrast';

export type CardRole = 'none' | 'front' | 'back';

export interface Point2D {
  x: number;
  y: number;
}

export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

export interface BrushStroke {
  id: string;
  tool: 'erase' | 'blur';
  size: number;
  points: Point2D[];
}

export interface EnhancementSettings {
  filter: FilterPreset;
  shadowRemoval: number;
  glareReduction: number;
  brightness: number;
  contrast: number;
  sharpness: number;
}

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  opacity: number;
}

export interface SignatureStamp {
  dataUrl: string;
  x: number; // normalized center 0..1
  y: number; // normalized center 0..1
  widthRatio: number; // normalized width 0.1..0.6
}

export interface PageSnapshot {
  corners: QuadCorners;
  rotation: 0 | 90 | 180 | 270;
  enhancements: EnhancementSettings;
  strokes: BrushStroke[];
  watermark: WatermarkSettings;
  signature?: SignatureStamp | null;
  edgeSource?: 'ai' | 'local' | 'manual';
}

export interface ScannedPage {
  id: string;
  title: string;
  originalDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  corners: QuadCorners;
  rotation: 0 | 90 | 180 | 270;
  enhancements: EnhancementSettings;
  strokes: BrushStroke[];
  watermark: WatermarkSettings;
  signature?: SignatureStamp | null;
  processedDataUrl: string;
  processedWidth: number;
  processedHeight: number;
  cardRole: CardRole;
  edgeSource?: 'ai' | 'local' | 'manual';
  cropApproved?: boolean;
  autoDefaults?: {
    corners: QuadCorners;
    enhancements: EnhancementSettings;
    edgeSource?: 'ai' | 'local' | 'manual';
    detectedProfile?: 'document' | 'card';
  };
  ocrText?: string;
  createdAt: number;
}

export type CardLayoutPreset = 'vertical' | 'horizontal' | 'custom';

export interface CardPosition {
  xMm: number;
  yMm: number;
}

export interface CardA4Config {
  frontPageId: string | null;
  backPageId: string | null;
  layout: CardLayoutPreset;
  cardWidthMm: number;
  cardHeightMm: number;
  scalePercent: number;
  showCutGuides: boolean;
  frontPos: CardPosition;
  backPos: CardPosition;
}

export type CompressionLevel = 'high' | 'medium' | 'print';

export type SavedFileFormat = 'pdf' | 'docx' | 'csv' | 'xlsx';

export type SyncStatus = 'local' | 'queued' | 'syncing' | 'synced' | 'error';

export type FileCategory = 'document' | 'id-card' | 'spreadsheet' | 'other';

export interface DocumentFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface ScanBatchFolder {
  id: string;
  name: string;
  pages: ScannedPage[];
  activePageId: string | null;
  cardConfig: CardA4Config;
  folderId?: string | null;
  syncStatus?: SyncStatus;
  driveFileId?: string;
  driveWebLink?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SavedDocumentRecord {
  id: string;
  name: string;
  format: SavedFileFormat;
  category?: FileCategory;
  folderId?: string | null;
  mimeType: string;
  blob: Blob;
  sizeBytes: number;
  originalSizeBytes?: number;
  savingsPercent?: number;
  compressionLevel?: CompressionLevel;
  pageDataUrls?: string[];
  pageCount?: number;
  thumbnailUrl?: string;
  syncStatus: SyncStatus;
  driveFileId?: string;
  driveWebLink?: string;
  lastError?: string;
  isLocked?: boolean;
  createdAt: number;
}

export interface GoogleUserProfile {
  uid?: string;
  name: string;
  email: string;
  picture?: string;
  isDemo: boolean;
  driveAuthorized?: boolean;
}

export interface SyncSettings {
  googleClientId: string;
  autoSync: boolean;
  keepLocalAfterSync?: boolean;
  appendSyncSuffix?: boolean;
  syncScanFolders?: boolean;
  targetLocalFolderId?: string | null;
  demoMode: boolean;
  simulatedOffline: boolean;
  driveFolderId?: string;
  driveFolderName: string;
}
