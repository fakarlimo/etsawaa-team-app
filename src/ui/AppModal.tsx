import { createContext, useContext } from 'react';
import { Modal, type ModalProps } from 'react-native';
import { create } from 'zustand';

/**
 * While the call screen is open, the app's windows step aside: on both systems a window opened
 * earlier stays above every page, so it hid the call behind it. They come back when the call is
 * made small or ends. Windows that belong to the call itself sit inside `OverCall`.
 */
export const useCallOnScreen = create<{ on: boolean }>(() => ({ on: false }));
export const OverCall = createContext(false);

export function AppModal({ visible = true, ...props }: ModalProps) {
  const covered = useCallOnScreen((s) => s.on);
  const mine = useContext(OverCall);
  return <Modal {...props} visible={visible && (mine || !covered)} />;
}
