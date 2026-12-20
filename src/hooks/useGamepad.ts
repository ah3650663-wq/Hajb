import { useEffect, useRef, useState } from 'react';
import { ControllerShieldCombo } from '../types';

export interface GamepadStatus {
  connected: boolean;
  name: string;
  controllerType: 'playstation' | 'xbox' | 'generic' | null;
  pressedButtons: number[];
  connectedCount: number;
  lastChangedAt: number | null;
}

function detectControllerType(id: string): 'playstation' | 'xbox' | 'generic' {
  const lower = id.toLowerCase();
  if (/dualsense|dualshock|playstation|sony|054c/.test(lower)) return 'playstation';
  if (/xbox|xinput|microsoft|045e/.test(lower)) return 'xbox';
  return 'generic';
}

export function getControllerShortLabel(status: GamepadStatus): string {
  if (!status.connected) return 'غير متصلة';
  if (status.controllerType === 'playstation') return 'يد PlayStation متصلة';
  if (status.controllerType === 'xbox') return 'يد Xbox متصلة';
  return 'يد تحكم متصلة';
}

function isComboActive(combo: ControllerShieldCombo, pressed: boolean[]): boolean {
  if (combo === 'none') return false;
  if (combo === 'l3_r3') return Boolean(pressed[10] && pressed[11]);
  if (combo === 'select_start') return Boolean(pressed[8] && pressed[9]);
  if (combo === 'l1_r1') return Boolean(pressed[4] && pressed[5]);
  return false;
}

export const COMBO_LABELS: Record<ControllerShieldCombo, string> = {
  l3_r3: 'ضغط العصاتين معاً (L3 + R3)',
  select_start: 'Share/View + Options/Menu',
  l1_r1: 'L1 + R1 (أو LB + RB)',
  none: 'معطّل (يدوي من الشاشة فقط)',
};

export function useGamepad(
  shieldCombo: ControllerShieldCombo,
  onTriggerShield: () => void
): GamepadStatus {
  const [status, setStatus] = useState<GamepadStatus>({
    connected: false,
    name: '',
    controllerType: null,
    pressedButtons: [],
    connectedCount: 0,
    lastChangedAt: null,
  });

  const comboHeldRef = useRef(false);
  const triggerRef = useRef(onTriggerShield);
  triggerRef.current = onTriggerShield;

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }

    let animId = 0;

    const readPads = (eventPad?: Gamepad | null) => {
      let pads: (Gamepad | null)[] = [];
      try {
        pads = Array.from(navigator.getGamepads());
      } catch {
        pads = [];
      }
      if (eventPad && !pads.some((p) => p && p.index === eventPad.index)) {
        pads = [eventPad, ...pads];
      }

      const validPads = pads.filter((p): p is Gamepad => p !== null && p.connected !== false);
      const activePad = validPads[0] ?? null;

      if (activePad) {
        const pressedFlags = activePad.buttons.map((b) => b.pressed);
        const pressedIndices: number[] = [];
        for (let i = 0; i < pressedFlags.length; i += 1) {
          if (pressedFlags[i]) pressedIndices.push(i);
        }

        const comboNow = isComboActive(shieldCombo, pressedFlags);
        if (comboNow && !comboHeldRef.current) {
          comboHeldRef.current = true;
          triggerRef.current();
        } else if (!comboNow) {
          comboHeldRef.current = false;
        }

        setStatus((prev) => {
          const sameName = prev.name === activePad.id;
          const sameConn = prev.connected === true;
          const sameCount = prev.connectedCount === validPads.length;
          const sameBtns =
            prev.pressedButtons.length === pressedIndices.length &&
            prev.pressedButtons.every((v, i) => v === pressedIndices[i]);
          if (sameName && sameConn && sameCount && sameBtns) return prev;
          return {
            connected: true,
            name: activePad.id,
            controllerType: detectControllerType(activePad.id),
            pressedButtons: pressedIndices,
            connectedCount: validPads.length,
            lastChangedAt: sameConn && sameName ? prev.lastChangedAt : Date.now(),
          };
        });
      } else {
        comboHeldRef.current = false;
        setStatus((prev) =>
          prev.connected
            ? {
                connected: false,
                name: '',
                controllerType: null,
                pressedButtons: [],
                connectedCount: 0,
                lastChangedAt: Date.now(),
              }
            : prev
        );
      }
    };

    const poll = () => {
      readPads();
      animId = window.requestAnimationFrame(poll);
    };

    const onConnected = (e: GamepadEvent) => readPads(e.gamepad);
    const onDisconnected = () => readPads();

    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    const fallbackTimer = window.setInterval(() => readPads(), 500);
    animId = window.requestAnimationFrame(poll);

    return () => {
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
      window.clearInterval(fallbackTimer);
      window.cancelAnimationFrame(animId);
    };
  }, [shieldCombo]);

  return status;
}
