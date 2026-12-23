import { type RefObject, useEffect, useRef, useState } from 'react'
import type { Scenery } from '../stage/scenery'
import { type Shot, Stage } from '../stage/stage'

/** Opens the 3D stage on a canvas, keeps it showing the latest shot, and closes it with the page. */
export function useStage<T>(canvas: RefObject<HTMLCanvasElement | null>, open: () => Scenery<T>, shot: Shot<T>, drawn?: () => void) {
  const [stage, setStage] = useState<Stage<T>>()
  const [failed, setFailed] = useState(false)
  const after = useRef(drawn)
  useEffect(() => { after.current = drawn })
  useEffect(() => {
    if (!canvas.current) return
    let made: Stage<T>
    try {
      made = new Stage(canvas.current, open(), () => { after.current?.() })
    } catch (error) {
      console.error(error)
      setFailed(true)
      return
    }
    setStage(made)
    return () => { made.dispose() }
  }, [canvas, open])
  useEffect(() => { stage?.show(shot) }, [stage, shot])
  return { stage, failed }
}
