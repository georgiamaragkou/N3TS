import * as THREE from 'three';

export type SolidId =
  | 'cube'
  | 'rect_prism'
  | 'square_pyramid'
  | 'triangular_pyramid'
  | 'cylinder'
  | 'cone';

export type AppScreen = 'menu' | 'explore';

export type FlowStep = 'select' | 'predict' | 'fold' | 'feedback';

export type PredictionChoice = 'valid' | 'invalid' | null;

export type XRSessionModeType = 'inline' | 'immersive-ar' | 'immersive-vr';

export interface SolidMeta {
  id: SolidId;
  name: string;
  shortName: string;
  accentColor: string;
  pastelColor: string;
  hint: string;
}

export interface NetMeta {
  id: string;
  solidId: SolidId;
  index: number; // 0..3
  label: string;
  isValid: boolean;
  reasonGreek: string;
}

export interface NetProgressRecord {
  completed: boolean;
  predictedCorrectly: boolean;
}

export interface FoldingNetInstance {
  meta: NetMeta;
  root: THREE.Group;
  setFold: (t: number) => void;
  setShowDiagnostics: (show: boolean) => void;
  dispose: () => void;
}

export interface AppSnapshot {
  screen: AppScreen;
  activeSolidId: SolidId | null;
  activeNetIndex: number | null;
  step: FlowStep;
  prediction: PredictionChoice;
  foldProgress: number; // 0..1
  isAutoPlaying: boolean;
  isAutoRotating: boolean;
  scaleFactor: number;
  xrMode: XRSessionModeType;
  xrSupport: {
    ar: boolean;
    vr: boolean;
  };
  xrStatusNotice: string | null;
  progress: Record<string, NetProgressRecord>;
  soundMuted: boolean;
}
