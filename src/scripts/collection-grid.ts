const ROW_UNIT = 1;

function layoutGrid(container: HTMLElement) {
  const figures = Array.from(container.querySelectorAll<HTMLElement>(':scope > .collection-figure'));
  if (figures.length === 0) return;

  container.classList.remove('is-masonry');
  for (const figure of figures) {
    figure.style.gridRowEnd = '';
  }

  const styles = getComputedStyle(container);
  const columnCount = styles.gridTemplateColumns.split(' ').filter(Boolean).length;
  if (columnCount <= 1) return;

  const rowGap = Number.parseFloat(styles.rowGap) || 0;
  const heights = figures.map((figure) => figure.getBoundingClientRect().height);

  container.classList.add('is-masonry');
  figures.forEach((figure, index) => {
    const height = heights[index] ?? 0;
    const span = Math.max(1, Math.ceil((height + rowGap) / ROW_UNIT));
    figure.style.gridRowEnd = `span ${span}`;
  });
}

function initCollectionGrid() {
  const containers = Array.from(
    document.querySelectorAll<HTMLElement>('.collection-page[data-layout="grid"] .collection-grid-group'),
  );
  if (containers.length === 0) return;

  let frame = 0;
  const relayout = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = 0;
      containers.forEach(layoutGrid);
    });
  };

  containers.forEach(layoutGrid);
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout, { once: true });
  void document.fonts.ready.then(relayout).catch(() => {});
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCollectionGrid, { once: true });
} else {
  initCollectionGrid();
}
