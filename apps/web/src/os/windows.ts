import { create } from "zustand";

/** Position et taille des fenêtres : état local de l'écran. Quelles fenêtres sont ouvertes vit dans l'URL. */
export type Frame = { x: number; y: number; w: number; h: number };

export const defaultFrame = (index: number): Frame => ({
  x: 140 + index * 36,
  y: 68 + index * 28,
  w: 900,
  h: 580,
});

type WindowStore = {
  frames: Record<string, Frame>;
  move: (id: string, index: number, frame: Partial<Frame>) => void;
};

export const useWindows = create<WindowStore>((set) => ({
  frames: {},
  move: (id, index, frame) =>
    set((state) => ({
      frames: { ...state.frames, [id]: { ...(state.frames[id] ?? defaultFrame(index)), ...frame } },
    })),
}));
