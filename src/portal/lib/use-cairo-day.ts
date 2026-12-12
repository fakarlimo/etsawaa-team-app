import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { cairoDay, nextCairoMidnight } from "./work-activity";

export function useCairoDay() {
  const [day, setDay] = useState(cairoDay);
  useEffect(() => {
    let timer: number;
    const update = () => {
      clearTimeout(timer);
      const now = Date.now();
      setDay(cairoDay(now));
      timer = setTimeout(update, nextCairoMidnight(now) - now);
    };
    update();
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") update(); });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return day;
}
