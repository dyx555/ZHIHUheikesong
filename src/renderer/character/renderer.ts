import type { Pose } from '../pet/machine'
import type { PoseOpt } from '../pet/router'

export interface PetRenderer {
  readonly front: { readonly currentFrame: number; readonly totalFrames: number; readonly isPlaying: boolean; stop(): void }
  loadPose(pose: Pose): Promise<PoseOpt | undefined>
  applySound(): void
}
