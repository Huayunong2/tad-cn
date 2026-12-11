import * as React from "react";
import { default as ReactDefault, useEffect, useRef } from "react";
import { GridPane, OpenURLFn } from "./GridPane";
import { FilterBar, RowCounts } from "./ui/FilterBar";
import { ViewSidebar } from "./ui/ViewSidebar";
import { ActivityBar } from "./ui/ActivityBar";
import { DataSourcePanel } from "./ui/DataSourcePanel";
import { Toast } from "./ui/Toast";
import { FormulaBar } from "./ui/FormulaBar";
import { ErrorDialog, ExportDialog, ExportProgressDialog, LoadingOverlay, OpenTableDialog } from "./ui/Dialogs";
import * as actions from "../actions";
import { AppState, ExportFormat, ParquetExportOptions } from "../AppState";
import * as oneref from "oneref";
import { mutableGet, StateRef } from "oneref";
import { DataSourcePath, FilterExp, ReltabConnection, resolvePath } from "reltab";
import { useDeepCompareEffect } from "use-deep-compare";
import { Timer } from "../Timer";
import { SimpleClipboard } from "./SimpleClipboard";
import { CellClickData } from "./CellClickData";
import { SelectionChangeData } from "./SelectionChangeData";
import { listedView } from "../ViewState";
import type { ExportWhat } from "../viewExport";
import { followSystemAppearance } from "../colorScheme";
/**
 * top level application pane
 */

export type NewWindowFn = (
  path: DataSourcePath,
  stateRef: StateRef<AppState>
) => void;

export interface AppPaneBaseProps {
  newWindow: NewWindowFn;
  openURL: OpenURLFn;
  showDataSources?: boolean;
  clipboard: SimpleClipboard;
  embedded: boolean;
  rightFooterSlot?: JSX.Element;
  fileActions?: React.ReactNode | ((source?: DataSourcePath) => React.ReactNode);
  onDropFiles?: (files: File[]) => void;
  onBeginExport?: () => void;
  onFilter?: (filterExp: FilterExp) => void;
  onBrowseExportPath?: (exportFormat: ExportFormat) => void;
  onExportFile?: (
    exportFormat: ExportFormat,
    exportPath: string,
    parquetExportOptions: ParquetExportOptions,
    /** The filtered rows, or the view as shown (#144). */
    what: ExportWhat
  ) => void;
  onCellClick?: (cell: CellClickData) => void;
  onSelectionChange?: (data: SelectionChangeData) => void;
}

export type AppPaneProps = AppPaneBaseProps & oneref.StateRefProps<AppState>;

const handleViewConfirmDialogReplace = async (stateRef: StateRef<AppState>) => {
  const appState = mutableGet(stateRef);
  actions.setViewConfirmDialogOpen(false, null, stateRef);
  actions.replaceView(appState.viewConfirmSourcePath!, stateRef);
};

const handleViewConfirmDialogNewWindow = (
  newWindow: NewWindowFn,
  stateRef: StateRef<AppState>
) => {
  const appState = mutableGet(stateRef);
  actions.setViewConfirmDialogOpen(false, null, stateRef);
  newWindow(appState.viewConfirmSourcePath!, stateRef);
};

const handleViewConfirmDialogClose = (stateRef: StateRef<AppState>) => {
  actions.setViewConfirmDialogOpen(false, null, stateRef);
};

async function setTitleFromDSPath(
  rtc: ReltabConnection,
  dsPath: DataSourcePath
) {
  const node = await resolvePath(rtc, dsPath);
  const title = "Tad CN — " + node.displayName;
  document.title = title;
}

function timerShowModal(timer: Timer): boolean {
  return timer.running && timer.elapsed > 500;
}

export const AppPane: React.FunctionComponent<AppPaneProps> = ({
  newWindow,
  appState,
  stateRef,
  clipboard,
  showDataSources: rawShowDataSources,
  openURL,
  embedded,
  rightFooterSlot,
  fileActions,
  onDropFiles,
  onBeginExport,
  onFilter,
  onBrowseExportPath,
  onExportFile,
  onCellClick,
  onSelectionChange
}: AppPaneProps) => {
  const { activity } = appState;
  const dataSourceExpanded = activity === "DataSource";
  const pivotPropsExpanded = activity === "Pivot";
  let mainContents: JSX.Element | null = null;
  const showDataSources =
    rawShowDataSources === undefined ? true : rawShowDataSources;

  const { rtc, viewState } = appState;

  let dsPath = viewState?.dsPath;

  // Dark mode follows the system (#159); embedded, the host page decides.
  useEffect(() => {
    if (!embedded) {
      followSystemAppearance();
    }
  }, [embedded]);

  // ⌘Z and ⇧⌘Z (Ctrl+Z, Ctrl+Y) undo and redo changes to the view, except
  // in text fields. Embedded in another app, only while Tad has the focus.
  const paneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target: HTMLElement | Window | null = embedded ? paneRef.current : window;
    if (target == null) {
      return;
    }
    const onKeyDown = (e: Event) => {
      actions.handleUndoKey(e as KeyboardEvent, stateRef);
    };
    target.addEventListener("keydown", onKeyDown);
    return () => target.removeEventListener("keydown", onKeyDown);
  }, [embedded, stateRef]);

  useDeepCompareEffect(() => {
    if (rtc && dsPath) {
      setTitleFromDSPath(rtc, dsPath);
    }
  }, [dsPath]);

  let centerPane: JSX.Element | null;

  // We should probably make pivot sidebar deal better with an empty table, but...
  let pivotSidebar: JSX.Element | null;

  if (
    appState.initialized &&
    viewState !== null &&
    viewState.dataView !== null
  ) {
    pivotSidebar = (
      <ViewSidebar expanded={pivotPropsExpanded} viewState={listedView(viewState)} stateRef={stateRef} />
    );
    const loadingModal =
      timerShowModal(appState.appLoadingTimer) ||
      timerShowModal(viewState.loadingTimer) ? (
        <LoadingOverlay embedded={embedded} />
      ) : null;
    const desktopControls = fileActions ? {
      fileActions: typeof fileActions === "function" ? fileActions(viewState.dsPath) : fileActions,
      onExport: onBeginExport,
      beforeGrid: <>
        <FilterBar appState={appState} stateRef={stateRef} onFilter={onFilter} aboveGrid />
        <FormulaBar viewState={viewState} stateRef={stateRef} />
      </>,
      footer: <><RowCounts appState={appState} />{rightFooterSlot}</>,
    } : undefined;
    centerPane = (
      <div className="center-app-pane tui-center">
        {loadingModal}
        {!desktopControls ? <FormulaBar viewState={viewState} stateRef={stateRef} /> : null}
        <GridPane
          appState={appState}
          viewState={appState.viewState}
          stateRef={stateRef}
          clipboard={clipboard}
          openURL={openURL}
          embedded={embedded}
          onCellClick={onCellClick}
          onSelectionChange={onSelectionChange}
          desktopControls={desktopControls}
        />
        <Toast toast={appState.toast} stateRef={stateRef} />
        {!desktopControls ? <FilterBar
          appState={appState}
          stateRef={stateRef}
          rightFooterSlot={rightFooterSlot}
          onFilter={onFilter}
        /> : null}
      </div>
    );
  } else {
    pivotSidebar = null;
    centerPane = timerShowModal(appState.appLoadingTimer) ? (
      <LoadingOverlay embedded={embedded} />
    ) : fileActions ? (
      <div className="center-app-pane tad-ui tui-file-start">
        <h1>打开表格</h1>
        <p>将文件拖到这里，或从电脑中选择文件。</p>
        <div className="tui-file-toolbar">{typeof fileActions === "function" ? fileActions() : fileActions}</div>
      </div>
    ) : null;
  }
  const dataSourceSidebar = !showDataSources ? null : (
    <DataSourcePanel
      expanded={dataSourceExpanded}
      stateRef={stateRef}
      openPath={viewState?.dsPath ?? null}
    />
  );
  mainContents = (
    <div
      className="container-fluid full-height main-container tad-app-pane"
      ref={paneRef}
      onDragOver={(e) => {
        if (onDropFiles && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        if (onDropFiles && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          onDropFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <ActivityBar activity={activity} showDataSources={showDataSources} stateRef={stateRef} />
      {dataSourceSidebar}
      {pivotSidebar}
      {centerPane}
      <ExportDialog
        appState={appState}
        stateRef={stateRef}
        onBrowseExportPath={onBrowseExportPath}
        onExportFile={onExportFile}
      />
      <ExportProgressDialog appState={appState} stateRef={stateRef} />
      <OpenTableDialog
        open={appState.viewConfirmDialogOpen}
        onReplace={() => handleViewConfirmDialogReplace(stateRef)}
        onNewWindow={() => handleViewConfirmDialogNewWindow(newWindow, stateRef)}
        onCancel={() => handleViewConfirmDialogClose(stateRef)}
      />
      <ErrorDialog error={appState.openError} onClose={() => actions.setOpenError(null, stateRef)} />
    </div>
  );
  return mainContents;
};

// Useful for checking for duplicate React versions
export const tadReact = ReactDefault;
