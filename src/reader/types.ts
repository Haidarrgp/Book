import type { GestureCallbacks } from "./gestures";

export interface RelocateInfo {
  page: number;
  total?: number;
  progress?: number;
  scrollTop?: number;
  location?: string;
  chapter?: string;
}

export interface ViewerApi {
  next: () => void;
  prev: () => void;
  goToPage: (page: number) => void;
  goToLocation: (cfi: string) => void;
  getPageText: () => Promise<string>;
}

export interface ViewerProps extends GestureCallbacks {
  initialPage: number;
  initialScroll: number;
  initialLocation?: string;
  zoom: number;
  night?: boolean;
  onRelocate: (i: RelocateInfo) => void;
  onReady: (total: number) => void;
  onError: (msg: string) => void;
}
