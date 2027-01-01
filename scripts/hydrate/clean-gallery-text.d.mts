export declare function titleFromUrl(url: string | undefined): string;
export declare function cleanGallery(gallery: unknown): {
  gallery: Record<string, string>[];
  changed: number;
  dropped: (string | undefined)[];
};
