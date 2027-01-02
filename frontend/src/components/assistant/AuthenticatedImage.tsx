'use client';

import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Loader2, Maximize2 } from 'lucide-react';
import assistantService from '../../services/assistantService';
import { AssistantImageReference } from '../../types/assistant';

interface AuthenticatedImageProps {
  imageRef: AssistantImageReference;
  onPreview?: (src: string, title: string) => void;
  className?: string;
}

/**
 * Fetches protected Copilot images with the authenticated Bearer JWT token
 * and converts them cleanly into local Blob URLs for inline display.
 */
export const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  imageRef,
  onPreview,
  className = '',
}) => {
  const [srcUrl, setSrcUrl] = useState<string | null>(imageRef.previewDataUrl || null);
  const [isLoading, setIsLoading] = useState(!imageRef.previewDataUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (imageRef.previewDataUrl) {
      setSrcUrl(imageRef.previewDataUrl);
      setIsLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    setIsLoading(true);
    setFailed(false);

    assistantService
      .fetchProtectedImageUrl(imageRef.url)
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdObjectUrl = blobUrl;
        setSrcUrl(blobUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [imageRef.url, imageRef.previewDataUrl]);

  if (isLoading) {
    return (
      <div
        className={`flex items-center justify-center gap-1.5 rounded-lg bg-black/15 border border-white/15 px-3 py-4 text-[10px] text-white/80 ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>Loading image...</span>
      </div>
    );
  }

  if (failed || !srcUrl) {
    return (
      <div
        className={`flex items-center gap-1.5 rounded-lg bg-black/15 border border-white/15 px-2.5 py-2 text-[10px] text-white/80 ${className}`}
      >
        <ImageIcon className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{imageRef.fileName} (preview unavailable)</span>
      </div>
    );
  }

  return (
    <div className={`relative group/img overflow-hidden rounded-lg border border-white/20 bg-black/10 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={srcUrl}
        alt={imageRef.fileName}
        className="max-h-40 w-full object-cover cursor-pointer transition-transform duration-200 group-hover/img:scale-[1.02]"
        onClick={() => onPreview?.(srcUrl, imageRef.fileName)}
      />
      <div className="px-2 py-1 bg-black/45 backdrop-blur-xs text-[9px] text-white/90 flex items-center justify-between gap-2">
        <span className="truncate">{imageRef.fileName}</span>
        {onPreview && (
          <button
            type="button"
            onClick={() => onPreview(srcUrl, imageRef.fileName)}
            aria-label={`Inspect ${imageRef.fileName}`}
            className="inline-flex items-center gap-0.5 text-white hover:underline shrink-0"
          >
            <Maximize2 className="w-2.5 h-2.5" />
          </button>
        )}
      </div>
    </div>
  );
};

export default AuthenticatedImage;
