import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Upload, Droplet, Sun, MousePointerClick, RefreshCcw, Download, Share2 } from 'lucide-react';
import { hexToRgb, rgbToHsl, hslToRgb, rgbToHex } from '../lib/color-utils';

const PRESET_COLORS = [
  '#E63946', '#F1FAEE', '#A8DADC', '#457B9D',
  '#1D3557', '#FFB703', '#FB8500', '#2A9D8F',
  '#E9C46A', '#F4A261', '#E76F51', '#264653',
];

// Default yellow hue based on the provided sample image
const DEFAULT_TARGET_HUE = 45;

export default function GarmentColorChanger() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hiddenCanvasRef = useRef<HTMLCanvasElement>(null);
  
  const [imageUrl, setImageUrl] = useState<string>('https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&auto=format&fit=crop&q=60'); // Fallback placeholder, but users should upload
  const [selectedColor, setSelectedColor] = useState<string>('#3498DB');
  const [saturationOffset, setSaturationOffset] = useState<number>(0);
  const [targetHue, setTargetHue] = useState<number>(DEFAULT_TARGET_HUE);
  const [hueTolerance, setHueTolerance] = useState<number>(15); // Tighter default tolerance
  const [minSaturation, setMinSaturation] = useState<number>(25); // Ignore skin/backgrounds

  
  // Custom RGB State
  const [r, setR] = useState<number>(52);
  const [g, setG] = useState<number>(152);
  const [b, setB] = useState<number>(219);

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [pickerActive, setPickerActive] = useState<boolean>(false);

  // Sync Hex to RGB inputs
  useEffect(() => {
    const [newR, newG, newB] = hexToRgb(selectedColor);
    setR(newR); setG(newG); setB(newB);
  }, [selectedColor]);

  const handleRgbChange = (colorAttr: 'r' | 'g' | 'b', value: number) => {
    let newR = r, newG = g, newB = b;
    if (colorAttr === 'r') { newR = value; setR(value); }
    if (colorAttr === 'g') { newG = value; setG(value); }
    if (colorAttr === 'b') { newB = value; setB(value); }
    setSelectedColor(rgbToHex(newR, newG, newB));
  };

  const loadImageToCanvas = useCallback((url: string) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const hCanvas = hiddenCanvasRef.current;
      const vCanvas = canvasRef.current;
      if (!hCanvas || !vCanvas) return;

      // Scale down image if it's too large to maintain fast processing
      const MAX_WIDTH = 800;
      let width = img.width;
      let height = img.height;

      if (width > MAX_WIDTH) {
        height = Math.floor((height * MAX_WIDTH) / width);
        width = MAX_WIDTH;
      }

      hCanvas.width = width;
      hCanvas.height = height;
      vCanvas.width = width;
      vCanvas.height = height;

      const hCtx = hCanvas.getContext('2d', { willReadFrequently: true });
      if (hCtx) {
        hCtx.drawImage(img, 0, 0, width, height);
        processImage();
      }
    };
    img.src = url;
  }, []);

  useEffect(() => {
    loadImageToCanvas(imageUrl);
  }, [imageUrl, loadImageToCanvas]);

  const processImage = useCallback(() => {
    const hCanvas = hiddenCanvasRef.current;
    const vCanvas = canvasRef.current;
    if (!hCanvas || !vCanvas) return;

    const hCtx = hCanvas.getContext('2d');
    const vCtx = vCanvas.getContext('2d');
    if (!hCtx || !vCtx) return;

    // Use requestAnimationFrame to avoid feeling sluggish on rapid slider moves
    requestAnimationFrame(() => {
      setIsProcessing(true);
      
      const width = hCanvas.width;
      const height = hCanvas.height;
      if (width === 0 || height === 0) {
        setIsProcessing(false);
        return;
      }

      const imgData = hCtx.getImageData(0, 0, width, height);
      const data = imgData.data;

      const [targetColorH, targetColorS] = rgbToHsl(...hexToRgb(selectedColor));
      
      const feather = 10; // degrees for smooth hue falloff

      for (let i = 0; i < data.length; i += 4) {
          const oR = data[i];
          const oG = data[i + 1];
          const oB = data[i + 2];
          const a = data[i + 3];

          if (a === 0) continue;

          const [h, s, l] = rgbToHsl(oR, oG, oB);

          let hueDiff = Math.abs(h - targetHue);
          if (hueDiff > 180) hueDiff = 360 - hueDiff;

          // 1. Hue Weight (Smooth feathering)
          let weight = 0;
          if (hueDiff <= hueTolerance) {
              weight = 1;
          } else if (hueDiff <= hueTolerance + feather) {
              weight = 1 - ((hueDiff - hueTolerance) / feather);
          }

          // 2. Saturation Falloff (Crucial for preventing skin/background bleeding)
          if (s < minSaturation) {
              weight = 0;
          } else if (s < minSaturation + 15) {
              weight *= (s - minSaturation) / 15; // Smooth blend into desaturated areas
          }
          
          // 3. Lightness Falloff (Preserve pure whites and pure blacks)
          if (l < 5 || l > 95) {
              weight = 0;
          } else if (l < 15) {
              weight *= (l - 5) / 10;
          } else if (l > 85) {
              weight *= (95 - l) / 10;
          }

          if (weight > 0) {
              const finalS = Math.min(100, Math.max(0, targetColorS + saturationOffset));
              const [nR, nG, nB] = hslToRgb(targetColorH, finalS, l);
              
              // Alpha blend based on the calculated weight
              data[i] = Math.round(oR + (nR - oR) * weight);
              data[i + 1] = Math.round(oG + (nG - oG) * weight);
              data[i + 2] = Math.round(oB + (nB - oB) * weight);
          }
      }

      vCtx.putImageData(imgData, 0, 0);
      setIsProcessing(false);
    });
  }, [selectedColor, saturationOffset, targetHue, hueTolerance, minSaturation]);

  useEffect(() => {
    processImage();
  }, [processImage]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setImageUrl(event.target.result as string);
          setTargetHue(DEFAULT_TARGET_HUE); // Reset target hue
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!pickerActive) return;

    const vCanvas = canvasRef.current;
    const hCanvas = hiddenCanvasRef.current; // Sample from original unedited image
    if (!vCanvas || !hCanvas) return;

    const rect = vCanvas.getBoundingClientRect();
    
    // Calculate scale factor in case css size differs from internal canvas resolution
    const scaleX = vCanvas.width / rect.width;
    const scaleY = vCanvas.height / rect.height;

    const x = Math.floor((e.clientX - rect.left) * scaleX);
    const y = Math.floor((e.clientY - rect.top) * scaleY);

    const ctx = hCanvas.getContext('2d');
    if (!ctx) return;

    const pixel = ctx.getImageData(x, y, 1, 1).data;
    const [h] = rgbToHsl(pixel[0], pixel[1], pixel[2]);
    
    setTargetHue(h);
    setPickerActive(false);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'chromastudio-rendered.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'chromastudio-rendered.png', { type: 'image/png' });
      
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: 'ChromaStudio Custom Render',
            text: 'Check out this garment color I made in ChromaStudio!',
            files: [file]
          });
        } catch (error) {
          console.error('Error sharing overlay:', error);
        }
      } else {
        alert('Sharing files is not supported on this device/browser.');
      }
    }, 'image/png');
  };

  return (
    <div className="flex flex-col lg:flex-row h-screen w-full bg-[#FFFFFF] text-[#1A1A1A] font-['Helvetica_Neue',Helvetica,Arial,sans-serif] overflow-hidden">
      
      {/* Main Viewer - Left (lg) */}
      <div className="flex-1 flex flex-col items-center justify-center relative p-8 order-2 lg:order-1 overflow-auto md:overflow-hidden border-t border-[#EEEEEE] lg:border-t-0 bg-[#FFFFFF]">
         
         <div className="relative flex items-center justify-center w-full h-full max-w-full max-h-full">
            {isProcessing && (
               <div className="absolute top-2 right-2 flex items-center gap-2 bg-white/90 backdrop-blur px-3 py-1.5 rounded text-[11px] font-semibold tracking-wider uppercase text-[#1A1A1A] shadow-sm z-10 border border-[#EEEEEE]">
                  <RefreshCcw className="w-3 h-3 animate-spin" />
                  Processing
               </div>
            )}
            
            <canvas 
              ref={canvasRef} 
              onClick={handleCanvasClick}
              className={`max-w-full max-h-[85vh] object-contain transition-opacity duration-300 ${pickerActive ? 'cursor-crosshair' : 'cursor-default'}`} 
            />
            <canvas ref={hiddenCanvasRef} className="hidden" />
            
            {pickerActive && (
               <div className="absolute inset-x-0 bottom-4 text-center pointer-events-none">
                  <span className="bg-[#1A1A1A] text-[#FFFFFF] text-[11px] font-semibold uppercase tracking-[1px] px-4 py-2 rounded shadow-lg backdrop-blur inline-flex items-center gap-2">
                     <MousePointerClick className="w-4 h-4" />
                     Click target area
                  </span>
               </div>
            )}
         </div>

         <div className="absolute bottom-8 left-8 text-[12px] text-[#757575] hidden lg:block">
           Studio Render Engine v2.4 • Standard View
         </div>
      </div>

      {/* Sidebar - Right */}
      <aside className="w-full lg:w-[340px] flex-shrink-0 border-l lg:border-[#EEEEEE] bg-[#F9F9FB] flex flex-col p-8 overflow-y-auto order-1 lg:order-2 relative z-10 shadow-[0_0_40px_rgba(0,0,0,0.02)] lg:shadow-none">
         <div className="text-[14px] font-bold tracking-[2px] uppercase mb-12">ChromaStudio</div>
         
         {/* Actions */}
         <div className="flex flex-col gap-3 mb-8">
            <label className="cursor-pointer bg-[#FFFFFF] border border-[#EEEEEE] px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-[1px] hover:bg-[#F0F0F0] transition-colors text-[#1A1A1A] flex items-center justify-center gap-2">
               <Upload className="w-3.5 h-3.5" />
               Upload Image
               <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
            <button 
              onClick={() => setPickerActive(!pickerActive)}
              className={`px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-[1px] transition-colors border flex items-center justify-center gap-2 ${pickerActive ? 'bg-[#1A1A1A] border-[#1A1A1A] text-[#FFFFFF]' : 'bg-[#FFFFFF] border-[#EEEEEE] hover:bg-[#F0F0F0] text-[#1A1A1A]'}`}
            >
              <Droplet className="w-3.5 h-3.5" />
              {pickerActive ? 'Cancel Picking' : 'Pick Default Hue'}
            </button>
            <div className="flex gap-3">
              <button 
                onClick={handleDownload}
                className="flex-1 bg-[#FFFFFF] px-4 py-3 text-[11px] font-semibold uppercase tracking-[1px] transition-colors border border-[#EEEEEE] hover:bg-[#F0F0F0] text-[#1A1A1A] flex items-center justify-center gap-2"
                title="Download Image"
              >
                <Download className="w-3.5 h-3.5" />
                Save
              </button>
              <button 
                onClick={handleShare}
                className="flex-1 bg-[#FFFFFF] px-4 py-3 text-[11px] font-semibold uppercase tracking-[1px] transition-colors border border-[#EEEEEE] hover:bg-[#F0F0F0] text-[#1A1A1A] flex items-center justify-center gap-2"
                title="Share Image"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
         </div>

         <div className="text-[11px] font-semibold uppercase tracking-[1px] text-[#757575] mb-4">Collection Presets</div>
         <div className="grid grid-cols-6 gap-3 mb-2">
            {PRESET_COLORS.map(color => (
              <button
                key={color}
                onClick={() => setSelectedColor(color)}
                className={`w-8 h-8 rounded-full border border-black/5 transition-transform ${selectedColor === color ? 'ring-2 ring-offset-2 ring-[#000000] scale-110' : 'hover:scale-110'}`}
                style={{ backgroundColor: color }}
                aria-label={`Select color ${color}`}
              />
            ))}
         </div>

         <div className="text-[11px] font-semibold uppercase tracking-[1px] text-[#757575] mb-4 mt-8">Custom RGB Tuning</div>
         <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Red</span><span>{r}</span>
               </div>
               <input 
                 type="range" min="0" max="255" value={r} 
                 onChange={(e) => handleRgbChange('r', parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
               />
            </div>
            <div className="flex flex-col gap-2">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Green</span><span>{g}</span>
               </div>
               <input 
                 type="range" min="0" max="255" value={g} 
                 onChange={(e) => handleRgbChange('g', parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
               />
            </div>
            <div className="flex flex-col gap-2">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Blue</span><span>{b}</span>
               </div>
               <input 
                 type="range" min="0" max="255" value={b} 
                 onChange={(e) => handleRgbChange('b', parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
               />
            </div>
         </div>

         <div className="text-[11px] font-semibold uppercase tracking-[1px] text-[#757575] mb-4 mt-8">Finish & Depth</div>
         <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Saturation</span><span>{saturationOffset > 0 ? '+' : ''}{saturationOffset}%</span>
               </div>
               <input 
                 type="range" min="-50" max="50" value={saturationOffset}
                 onChange={(e) => setSaturationOffset(parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
               />
            </div>

            <div className="flex flex-col gap-2 relative">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Select Tolerance</span><span>{hueTolerance}°</span>
               </div>
               <input 
                 type="range" min="2" max="60" value={hueTolerance}
                 onChange={(e) => setHueTolerance(parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
                 title="Increase if dress is partially uncolored. Decrease if skin/background gets colored."
               />
            </div>
            
            <div className="flex flex-col gap-2 relative mt-4">
               <div className="flex justify-between text-[12px] text-[#757575]">
                 <span>Min Saturation Threshold</span><span>{minSaturation}%</span>
               </div>
               <input 
                 type="range" min="0" max="60" value={minSaturation}
                 onChange={(e) => setMinSaturation(parseInt(e.target.value))}
                 className="w-full h-[2px] bg-[#E0E0E0] rounded-sm appearance-none cursor-pointer accent-[#000000]" 
                 title="Increase this to prevent coloring low-saturation areas like skin or grey backgrounds."
               />
            </div>
         </div>

         <div className="font-mono p-3 bg-[#FFFFFF] border border-[#EEEEEE] rounded text-center text-[14px] mt-8 tracking-[1px] text-[#1A1A1A]">
           HEX: {selectedColor.toUpperCase()}
         </div>
         
         <div className="flex-1 min-h-[32px]"></div>
         <div className="text-center text-[10px] text-[#757575] tracking-[1px] uppercase mt-4 lg:hidden">
           Studio Render Engine v2.4
         </div>
      </aside>
    </div>
  );
}
