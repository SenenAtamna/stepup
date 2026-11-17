import { useState, useEffect, useRef, useCallback } from 'react';
import { showError } from '@/utils/toast';

interface UseVoiceInputOptions {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  onTranscriptChange?: (transcript: string) => void;
}

interface UseVoiceInputReturn {
  isRecording: boolean;
  transcript: string;
  isSupported: boolean;
  error: string | null;
  startRecording: () => void;
  stopRecording: () => void;
  resetTranscript: () => void;
  toggleRecording: () => void;
}

/**
 * Hook for Hebrew voice input using Web Speech API
 * 
 * @example
 * const { isRecording, transcript, startRecording, stopRecording } = useVoiceInput({
 *   lang: 'he-IL',
 *   onTranscriptChange: (text) => setNotes(text)
 * });
 */
export function useVoiceInput(options: UseVoiceInputOptions = {}): UseVoiceInputReturn {
  const {
    lang = 'he-IL', // Hebrew (Israel)
    continuous = true,
    interimResults = true,
    onTranscriptChange,
  } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(false);
  
  const recognitionRef = useRef<any>(null);
  const finalTranscriptRef = useRef('');

  // Check browser support
  useEffect(() => {
    if (typeof window === 'undefined') {
      setIsSupported(false);
      return;
    }

    const SpeechRecognition = 
      (window as any).webkitSpeechRecognition || 
      (window as any).SpeechRecognition;
    
    setIsSupported(!!SpeechRecognition);

    if (!SpeechRecognition) {
      console.log('Speech recognition not supported in this browser');
      return;
    }

    // Initialize recognition
    const recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.continuous = continuous;
    recognition.interimResults = interimResults;

    recognition.onstart = () => {
      console.log('Voice recognition started');
      setIsRecording(true);
      setError(null);
    };

    recognition.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = finalTranscriptRef.current;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcriptPiece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcriptPiece + ' ';
        } else {
          interimTranscript += transcriptPiece;
        }
      }

      finalTranscriptRef.current = finalTranscript;
      const fullTranscript = (finalTranscript + interimTranscript).trim();
      
      setTranscript(fullTranscript);
      onTranscriptChange?.(fullTranscript);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      
      const errorMessages: Record<string, string> = {
        'no-speech': 'לא זוהתה דיבור. נסה שוב.',
        'audio-capture': 'המיקרופון לא זמין.',
        'not-allowed': 'גישה למיקרופון נדחתה.',
        'network': 'שגיאת רשת. בדוק את החיבור.',
        'aborted': 'ההקלטה בוטלה.',
      };

      const errorMessage = errorMessages[event.error] || `שגיאה: ${event.error}`;
      setError(errorMessage);
      setIsRecording(false);
    };

    recognition.onend = () => {
      console.log('Voice recognition ended');
      setIsRecording(false);
    };

    recognitionRef.current = recognition;

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {
          // Ignore errors on cleanup
        }
      }
    };
  }, [lang, continuous, interimResults, onTranscriptChange]);

  const startRecording = useCallback(() => {
    if (!isSupported) {
      showError('הקלטה קולית אינה נתמכת בדפדפן זה');
      setError('הקלטה לא נתמכת');
      return;
    }

    if (!recognitionRef.current) {
      setError('מערכת ההקלטה לא מוכנה');
      return;
    }

    try {
      finalTranscriptRef.current = transcript; // Continue from existing transcript
      recognitionRef.current.start();
    } catch (err: any) {
      console.error('Failed to start recognition:', err);
      setError('לא ניתן להתחיל הקלטה');
    }
  }, [isSupported, transcript]);

  const stopRecording = useCallback(() => {
    if (!recognitionRef.current) return;

    try {
      recognitionRef.current.stop();
    } catch (err) {
      console.error('Failed to stop recognition:', err);
    }
  }, []);

  const resetTranscript = useCallback(() => {
    setTranscript('');
    finalTranscriptRef.current = '';
    onTranscriptChange?.('');
  }, [onTranscriptChange]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return {
    isRecording,
    transcript,
    isSupported,
    error,
    startRecording,
    stopRecording,
    resetTranscript,
    toggleRecording,
  };
}

/**
 * Component wrapper for voice input button
 * 
 * @example
 * <VoiceInputButton
 *   onTranscript={(text) => setFieldValue(text)}
 *   className="my-button"
 * />
 */
export { default as VoiceInputButton } from '@/components/VoiceInputButton';
