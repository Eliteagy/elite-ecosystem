import type { ApiAdscale } from '../../shared/tipos'

declare global {
  interface Window {
    api: ApiAdscale
  }
}
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { src?: string; partition?: string; webpreferences?: string }
    }
  }
}
export {}
