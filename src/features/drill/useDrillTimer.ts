/**
 * 演習バッチ用のストップウォッチフック。
 * setIntervalの積み上げでは無く、開始時刻（startedAt）を保持して
 * 読み出し時に Date.now() との差分を計算する方式（タブが非アクティブで
 * インターバルが間引かれても実測時間が目減りしない）。
 * 表示更新は1秒インターバル or visibilitychange 復帰時の再計算のみで行う。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const DISPLAY_TICK_MS = 1000

export interface DrillTimerControls {
  elapsedMs: number
  isRunning: boolean
  start: () => void
  stop: () => void
  reset: () => void
  getElapsedMs: () => number
}

export function useDrillTimer(): DrillTimerControls {
  const startedAtRef = useRef<number | null>(null)
  const accumulatedMsRef = useRef(0)
  const [isRunning, setIsRunning] = useState(false)
  const [displayElapsedMs, setDisplayElapsedMs] = useState(0)

  const getElapsedMs = useCallback((): number => {
    if (startedAtRef.current === null) return accumulatedMsRef.current
    return accumulatedMsRef.current + (Date.now() - startedAtRef.current)
  }, [])

  const refreshDisplay = useCallback((): void => {
    setDisplayElapsedMs(getElapsedMs())
  }, [getElapsedMs])

  const start = useCallback((): void => {
    if (startedAtRef.current !== null) return
    startedAtRef.current = Date.now()
    setIsRunning(true)
  }, [])

  const stop = useCallback((): void => {
    if (startedAtRef.current === null) return
    accumulatedMsRef.current += Date.now() - startedAtRef.current
    startedAtRef.current = null
    setIsRunning(false)
    refreshDisplay()
  }, [refreshDisplay])

  const reset = useCallback((): void => {
    startedAtRef.current = null
    accumulatedMsRef.current = 0
    setIsRunning(false)
    setDisplayElapsedMs(0)
  }, [])

  useEffect(() => {
    if (!isRunning) return

    const intervalId = window.setInterval(refreshDisplay, DISPLAY_TICK_MS)

    function handleVisibilityChange(): void {
      if (document.visibilityState === 'visible') {
        refreshDisplay()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isRunning, refreshDisplay])

  return {
    elapsedMs: displayElapsedMs,
    isRunning,
    start,
    stop,
    reset,
    getElapsedMs,
  }
}
