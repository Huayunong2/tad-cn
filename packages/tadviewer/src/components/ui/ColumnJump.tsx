import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import { SearchField } from "./ColumnSearch";

interface Props {
  columns: { cid: string; title: string }[];
  onPick: (index: number) => void;
}

export function ColumnJump({ columns, onPick }: Props) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const list = React.useRef<HTMLDivElement>(null);
  const picked = React.useRef(false);
  const query = search.trim().toLocaleLowerCase();
  const results = React.useMemo(() => open
    ? columns.map((column, index) => ({ ...column, index })).filter(({ title, cid }) =>
      title.toLocaleLowerCase().includes(query) || cid.toLocaleLowerCase().includes(query)
    ) : [], [columns, open, query]);
  const first = results.find((column) => column.title.toLocaleLowerCase() === query) ?? results[0];
  const jump = (index: number) => {
    picked.current = true;
    setOpen(false);
    onPick(index);
  };

  return (
    <Popover.Root open={open} onOpenChange={(next) => { setOpen(next); if (next) setSearch(""); }}>
      <Popover.Trigger asChild>
        <button type="button" className="tui-btn" disabled={columns.length === 0}>跳到列</button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="tad-ui tui-pop tui-column-jump" aria-label="跳到列"
          side="bottom" sideOffset={6} collisionPadding={8}
          onCloseAutoFocus={(e) => {
            if (picked.current) {
              e.preventDefault();
              picked.current = false;
            }
          }}>
          <SearchField value={search} onChange={setSearch} autoFocus placeholder="输入列名" label="输入列名"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && first) {
                e.preventDefault();
                jump(first.index);
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                list.current?.querySelector("button")?.focus();
              }
            }} />
          <div ref={list} className="tui-column-jump-results" onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            const current = e.target as HTMLElement;
            const next = e.key === "ArrowDown" ? current.nextElementSibling : current.previousElementSibling;
            if (next instanceof HTMLButtonElement) {
              e.preventDefault();
              next.focus();
            }
          }}>
            {results.map(({ cid, title, index }) => (
              <button key={cid} type="button" className="tui-mi" onClick={() => jump(index)} title={title}>
                <span className="tui-column-jump-name">{title || cid}</span>
              </button>
            ))}
            {results.length === 0 ? <div className="tui-column-jump-empty" role="status">没有匹配的列</div> : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
