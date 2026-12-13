import { flowerLeafSamples } from './moodboard-mask.js';
import { allocate, extractPalette, palettePixelLimit } from './color-model.js';

function surface(width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), {width, height});
}

function photoBounds({data, width, height}) {
  // Trim rows and columns that are almost entirely blank (near-white or
  // transparent), as left by screenshots, frames or padded uploads.
  const blank = i => data[i + 3] < 128 || Math.min(data[i], data[i + 1], data[i + 2]) > 232;
  const rowBlank = y => { let n = 0; for (let x = 0; x < width; x++) if (blank(4 * (y * width + x))) n++; return n >= width * .97; };
  const colBlank = (x, y0, y1) => { let n = 0; for (let y = y0; y < y1; y++) if (blank(4 * (y * width + x))) n++; return n >= (y1 - y0) * .97; };
  let top = 0, bottom = height, left = 0, right = width;
  while (top < bottom - 1 && rowBlank(top)) top++;
  while (bottom - 1 > top && rowBlank(bottom - 1)) bottom--;
  while (left < right - 1 && colBlank(left, top, bottom)) left++;
  while (right - 1 > left && colBlank(right - 1, top, bottom)) right--;
  const full = {x:0, y:0, width, height};
  // Keep the full frame when trimming would leave only a sliver.
  if ((right - left) * (bottom - top) < width * height * .2) return full;
  // Only trim a frame around a rectangular photo: each trimmed side must end
  // on a solid photo edge. A bouquet shot on a white backdrop has ragged,
  // mostly blank outer rows, so its frame is kept and modelled as backdrop.
  const solidRow = y => { let n = 0; for (let x = left; x < right; x++) if (!blank(4 * (y * width + x))) n++; return n >= (right - left) * .8; };
  const solidCol = x => { let n = 0; for (let y = top; y < bottom; y++) if (!blank(4 * (y * width + x))) n++; return n >= (bottom - top) * .8; };
  const inset = Math.min(3, Math.floor((bottom - top) / 4), Math.floor((right - left) / 4));
  if ((top && !solidRow(top + inset)) || (bottom < height && !solidRow(bottom - 1 - inset)) ||
      (left && !solidCol(left + inset)) || (right < width && !solidCol(right - 1 - inset))) return full;
  return {x:left, y:top, width:right - left, height:bottom - top};
}

export function sampledPalette(img, count, flowers) {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const scale = Math.min(1, palettePixelLimit / Math.max(width, height));
  const canvas = surface(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  // Keep original sample values when reducing the raster used for clustering.
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  let pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (flowers) {
    // A white or transparent frame around the photo would be taken for the
    // backdrop, letting the real (often dark) backdrop through as a colour.
    const box = photoBounds(pixels);
    if (box.width !== pixels.width || box.height !== pixels.height) {
      pixels = ctx.getImageData(box.x, box.y, box.width, box.height);
    }
    const shrink = Math.min(1, 180 / Math.max(pixels.width, pixels.height));
    const thumb = surface(Math.max(1, Math.round(pixels.width * shrink)), Math.max(1, Math.round(pixels.height * shrink)));
    const small = thumb.getContext('2d', {willReadFrequently:true});
    small.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, thumb.width, thumb.height);
    const data = small.getImageData(0, 0, thumb.width, thumb.height).data;
    const background = flowerLeafSamples(data, thumb.width, thumb.height, 1, true);
    let foreground = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] >= 128 && !background[i / 4]) foreground++;
    }
    if (foreground < Math.max(1, thumb.width * thumb.height * .008)) return [];
    const darkNeutral = (data, index) => {
      const r=data[index],g=data[index+1],b=data[index+2];
      return Math.max(r,g,b)<74 && Math.max(r,g,b)-Math.min(r,g,b)<28;
    };
    let edge=0,darkEdge=0;
    for(let y=0;y<thumb.height;y++)for(let x=0;x<thumb.width;x++){
      if(x&&y&&x<thumb.width-1&&y<thumb.height-1)continue;
      const i=4*(y*thumb.width+x);
      edge++;
      if(data[i+3]>=128&&darkNeutral(data,i))darkEdge++;
    }
    const darkBackdrop=darkEdge>edge*.55;
    for (let y = 0; y < pixels.height; y++) {
      const row = Math.floor(y * thumb.height / pixels.height) * thumb.width;
      for (let x = 0; x < pixels.width; x++) {
        const column=Math.floor(x*thumb.width/pixels.width), index=(y*pixels.width+x)*4;
        const nearBackdrop=darkBackdrop&&darkNeutral(pixels.data,index)&&(
          (column>0&&background[row+column-1])||(column+1<thumb.width&&background[row+column+1])||
          (row>0&&background[row+column-thumb.width])||
          (row+thumb.width<background.length&&background[row+column+thumb.width])
        );
        if(background[row+column]||nearBackdrop)pixels.data[index+3]=0;
      }
    }
    // Shadows between blooms, dark vessels and tabletops are near-black with
    // almost no hue. They are not flower colours, so leave them out of the
    // flower-priority measurement unless they are nearly all that is left.
    const shadow=(r,g,b)=>{
      const high=Math.max(r,g,b),chroma=high-Math.min(r,g,b);
      return high<50||(high<74&&chroma<22);
    };
    let kept=0,lit=0;
    for(let i=0;i<pixels.data.length;i+=4){
      if(pixels.data[i+3]<128)continue;
      kept++;
      if(!shadow(pixels.data[i],pixels.data[i+1],pixels.data[i+2]))lit++;
    }
    if(lit>=Math.max(1,kept*.15)){
      for(let i=0;i<pixels.data.length;i+=4){
        if(pixels.data[i+3]>=128&&shadow(pixels.data[i],pixels.data[i+1],pixels.data[i+2]))pixels.data[i+3]=0;
      }
    }
  }
  const colors = extractPalette(pixels.data, count, pixels.width, flowers);
  const percentages = allocate(colors.map(color => color.weight), 100);
  return colors.map(({hex}, index) => ({hex, percent:percentages[index]})).filter(c => c.percent > 0);
}

export async function extractImagePalette(img, count, flowers, signal) {
  if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function' ||
      typeof createImageBitmap !== 'function') {
    signal.throwIfAborted();
    return sampledPalette(img, count, flowers);
  }
  try {
    const bitmap = await createImageBitmap(img);
    try {
      signal.throwIfAborted();
      const worker = new Worker(new URL('./image-palette-worker.js', import.meta.url), {type:'module'});
      const abort = () => worker.terminate();
      signal.addEventListener('abort', abort, {once:true});
      try {
        return await new Promise((resolve, reject) => {
          const finishAbort = () => reject(signal.reason);
          signal.addEventListener('abort', finishAbort, {once:true});
          worker.onmessage = ({data}) => {
            signal.removeEventListener('abort', finishAbort);
            if (data.error) reject(new Error(data.error));
            else resolve(data.colors);
          };
          worker.onerror = error => {
            signal.removeEventListener('abort', finishAbort);
            reject(error);
          };
          worker.postMessage({bitmap, count, flowers}, [bitmap]);
        });
      } finally {
        signal.removeEventListener('abort', abort);
        worker.terminate();
      }
    } finally {
      bitmap.close();
    }
  } catch {
    signal.throwIfAborted();
    return sampledPalette(img, count, flowers);
  }
}
