"use client";

import React from 'react';
import { Button } from "@/components/ui/button";
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { useVoiceInput } from '@/hooks/use-voice-input';
import { cn } from '@/lib/utils';

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  className?: string;
  variant?: 'default' | 'outline' | 'ghost' | 'destructive';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  showText?: boolean;
  appendMode?: boolean; // If true, appends to existing text. If false, replaces.
}

/**
 * Reusable voice input button with Hebrew speech recognition
 * 
 * @example
 * <VoiceInputButton
 *   onTranscript={(text) => setNotes(text)}
 *   showText={true}
 *   appendMode={true}
 * />
 */
export function VoiceInputButton({
  onTranscript,
  className,
  variant = 'outline',
  size = 'default',
  showText = true,
  appendMode = false,
}: VoiceInputButtonProps) {
  const { 
    isRecording, 
    transcript, 
    isSupported,
    error,
    toggleRecording 
  } = useVoiceInput({
    lang: 'he-IL',
    continuous: true,
    interimResults: true,
    onTranscriptChange: (text) => {
      if (appendMode) {
        onTranscript(text);
      }
    },
  });

  // When recording stops, send final transcript
  React.useEffect(() => {
    if (!isRecording && transcript && !appendMode) {
      onTranscript(transcript);
    }
  }, [isRecording, transcript, appendMode, onTranscript]);

  if (!isSupported) {
    return null; // Don't show button if not supported
  }

  return (
    <Button
      type="button"
      variant={isRecording ? 'destructive' : variant}
      size={size}
      onClick={toggleRecording}
      className={cn(
        isRecording && 'animate-pulse',
        className
      )}
      title={isRecording ? 'עצור הקלטה' : 'הקלטה קולית (עברית)'}
    >
      {isRecording ? (
        <>
          <MicOff className={cn('h-4 w-4', showText && 'ml-2')} />
          {showText && 'עצור'}
        </>
      ) : (
        <>
          <Mic className={cn('h-4 w-4', showText && 'ml-2')} />
          {showText && 'הקלטה'}
        </>
      )}
      {error && <span className="sr-only">{error}</span>}
    </Button>
  );
}

export default VoiceInputButton;
