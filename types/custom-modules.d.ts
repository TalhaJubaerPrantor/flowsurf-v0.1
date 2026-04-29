// Minimal module declarations to silence missing type errors for some third-party libs
// Add more precise typings later if desired.

declare module 'html-to-image' {
  export function toCanvas(node: any, options?: any): Promise<any>;
  export function toPng(node: any, options?: any): Promise<string>;
  export function toJpeg(node: any, options?: any): Promise<string>;
  export function toBlob(node: any, options?: any): Promise<Blob>;
  export function toSvg(node: any, options?: any): Promise<string>;
}

declare module 'html2canvas-pro' {
  function html2canvas(element: HTMLElement, options?: any): Promise<HTMLCanvasElement>;
  export default html2canvas;
}