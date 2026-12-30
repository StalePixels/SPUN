import { MOTD_COLUMNS, wrapText } from "@/lib/rules";
import styles from "./MotdPreview.module.css";

export function MotdPreview({ text }: { text: string }) {
  return (
    <div className={styles.preview} data-testid="motd-preview">
      {wrapText(text, MOTD_COLUMNS).map((line, i) => (
        <div key={i} className={styles.line}>
          {line}
        </div>
      ))}
    </div>
  );
}
