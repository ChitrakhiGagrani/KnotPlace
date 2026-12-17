let currentPane: '2d' | '3d' = '3d';

export function setActiveCanvasPane(pane: '2d' | '3d') {
  currentPane = pane;
}

export function getActiveCanvasPane(): '2d' | '3d' {
  return currentPane;
}
