export interface ImageSizeResult {
  width: number;
  height: number;
  type: string;
}

declare function imageSize(input: Uint8Array | string): ImageSizeResult;

export = imageSize;