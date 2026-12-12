import { useState } from 'react';
import { FileDown, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AnalysisResult } from '@/types/brief';

interface CopyBriefPdfButtonProps {
  analysis: AnalysisResult;
}

export function CopyBriefPdfButton({ analysis }: CopyBriefPdfButtonProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleClick = async () => {
    setIsGenerating(true);
    setMessage(null);

    try {
      // The PDF code is downloaded only when someone first needs it
      const { exportBriefPdf } = await import('@/lib/exportBriefPdf');
      const { hasUnsupportedCharacters } = exportBriefPdf(analysis);

      if (hasUnsupportedCharacters) {
        setMessage('PDF created, but some unsupported characters appear as "?".');
      }
    } catch (error) {
      console.error('PDF generation failed:', error);
      setMessage('Could not create the PDF. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="outline"
        size="default"
        onClick={() => void handleClick()}
        disabled={isGenerating}
      >
        {isGenerating ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <FileDown className="h-4 w-4" />
        )}
        {isGenerating ? 'Creating PDF...' : 'Copy Brief PDF'}
      </Button>
      {message && (
        <p role="alert" className="max-w-xs text-xs text-amber-700">
          {message}
        </p>
      )}
    </div>
  );
}