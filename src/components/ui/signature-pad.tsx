'use client';

import React, { useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Button } from '@/components/ui/button';

export interface SignaturePadRef {
  getSignature: () => string | null;
  clearSignature: () => void;
}

const SignaturePad = forwardRef<SignaturePadRef, {}>((props, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Set canvas size for high-density displays
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';


    const getEventPosition = (e: MouseEvent | TouchEvent, canvasEl: HTMLCanvasElement) => {
        const rect = canvasEl.getBoundingClientRect();
        if (e instanceof MouseEvent) {
            return { x: e.clientX - rect.left, y: e.clientY - rect.top };
        }
        // TouchEvent
        return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }

    const startDrawing = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      isDrawing.current = true;
      const pos = getEventPosition(e, canvas);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    };

    const draw = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      if (!isDrawing.current) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const pos = getEventPosition(e, canvas);
      ctx.lineTo(pos.x, pos.y);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    const stopDrawing = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.closePath();
      isDrawing.current = false;
    };

    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDrawing);
    canvas.addEventListener('mouseleave', stopDrawing);
    
    canvas.addEventListener('touchstart', startDrawing, { passive: false });
    canvas.addEventListener('touchmove', draw, { passive: false });
    canvas.addEventListener('touchend', stopDrawing);

    return () => {
      canvas.removeEventListener('mousedown', startDrawing);
      canvas.removeEventListener('mousemove', draw);
      canvas.removeEventListener('mouseup', stopDrawing);
      canvas.removeEventListener('mouseleave', stopDrawing);
      
      canvas.removeEventListener('touchstart', startDrawing);
      canvas.removeEventListener('touchmove', draw);
      canvas.removeEventListener('touchend', stopDrawing);
    };
  }, []);

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  
  const getSignatureDataURL = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    // Check if canvas is empty
    const blank = document.createElement('canvas');
    blank.width = canvas.width;
    blank.height = canvas.height;
    if (canvas.toDataURL() === blank.toDataURL()) {
        return null;
    }
    return canvas.toDataURL('image/png');
  };

  useImperativeHandle(ref, () => ({
    getSignature: getSignatureDataURL,
    clearSignature: clear,
  }));

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        className="w-full h-48 border rounded-md bg-white touch-none"
      />
      <Button type="button" variant="outline" onClick={clear} className="w-full">
        Limpiar Firma
      </Button>
    </div>
  );
});

SignaturePad.displayName = 'SignaturePad';

export default SignaturePad;

    