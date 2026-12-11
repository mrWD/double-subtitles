function createSidebarWithHistory() {
  const existedHistory = document.querySelector('.history');
  const existedHistoryList = document.querySelector('.historyList');

  if (existedHistory && existedHistoryList) {
    return { history: existedHistory, historyList: existedHistoryList };
  }

  const wrapper = preparePageForSidebar();
  if (!wrapper) {
    return null;
  }

  const sidebar = createSidebar();

  // Never leave a second toggle behind if the UI is built again.
  document.querySelectorAll('.sidebar-toggle-btn').forEach((btn) => btn.remove());

  // Add toggle button (lives outside sidebar so it's visible when sidebar is hidden)
  const toggleBtn = document.createElement('button');
  toggleBtn.classList.add('sidebar-toggle-btn');
  toggleBtn.textContent = '‹';
  toggleBtn.addEventListener('click', () => {
    const isHidden = sidebar.classList.contains('hidden');
    toggleSidebar(isHidden);
    toggleBtn.textContent = isHidden ? '›' : '‹';
    if (window.options) {
      window.options.showSidebar = isHidden;
      chrome.storage.sync.set({ options: window.options });
    }
  });

  toggleBtn.textContent = sidebar.classList.contains('hidden') ? '‹' : '›';

  wrapper.appendChild(toggleBtn);
  wrapper.appendChild(sidebar);

  // Position toggle button after sidebar is in DOM
  requestAnimationFrame(() => positionToggleButton());

  const history = document.createElement('div');
  history.classList.add('history');
  sidebar.appendChild(history);

  const historyTitle = document.createElement('div');
  historyTitle.classList.add('historyTitle');
  historyTitle.textContent = t('history');

  // Apply current font size to history title
  if (window.options && window.options.sidebarFontSize) {
    historyTitle.style.fontSize = `${window.options.sidebarFontSize}px`;
  }

  history.appendChild(historyTitle);

  const historySearchInput = document.createElement('input');
  historySearchInput.type = 'text';
  historySearchInput.id = 'searchHistory';
  historySearchInput.placeholder = t('searchTranslations');
  historySearchInput.classList.add('search-input');

  // Apply current font size to search input
  if (window.options && window.options.sidebarFontSize) {
    historySearchInput.style.fontSize = `${window.options.sidebarFontSize}px`;
  }

  historySearchInput.addEventListener('input', (e) => {
    const searchValue = e.target.value?.toLowerCase();
    const historyList = document.querySelector('.historyList');
    const historyElems = historyList.querySelectorAll('.historyElem');

    historyElems.forEach((elem) => {
      if (elem.textContent?.toLowerCase().includes(searchValue)) {
        elem.style.display = 'block';
      } else {
        elem.style.display = 'none';
      }
    });
  });

  const historySearch = document.createElement('div');
  historySearch.classList.add('historySearch');
  historySearch.appendChild(historySearchInput);

  history.appendChild(historySearch);

  // Sits in the sticky search block: the list below scrolls to its end on every
  // new line, so anything placed in the list itself would never be seen.
  refreshRatingPrompt();

  const historyList = document.createElement('div');
  historyList.classList.add('historyList');
  history.appendChild(historyList);

  // Ensure the sidebar has the correct width after creation
  if (window.options && window.options.sidebarWidth) {
    sidebar.style.width = window.options.sidebarWidth;
  }

  // Set initial font size
  if (window.options && window.options.sidebarFontSize) {
    updateSidebarFontSize(window.options.sidebarFontSize);
  }

  return { history, historyList };
}

function addLineToHistory({ text, translation, timestamp, sourceUrl }) {
  const sidebarState = createSidebarWithHistory();
  if (!sidebarState) {
    return;
  }

  const { historyList } = sidebarState;
  const normalizedText = text?.trim();

  if (!normalizedText) {
    return;
  }

  const lastHistoryElem = historyList.lastElementChild;

  if (
    (window.STREAMING_PLATFORM === 'youtube' || window.STREAMING_PLATFORM === 'twitch')
    && lastHistoryElem?.classList.contains('historyElem')
  ) {
    const previousText = lastHistoryElem.dataset.text ?? '';

    if (normalizedText === previousText) {
      return;
    }

    if (
      normalizedText.startsWith(previousText)
      || previousText.startsWith(normalizedText)
    ) {
      updateHistoryElement(lastHistoryElem, {
        text: normalizedText,
        translation,
      });
      saveHistoryToSession(historyList);
      scrollSidebarToBottom();
      return;
    }
  }

  const existingElem = Array.from(historyList.querySelectorAll('.historyElem'))
    .find((elem) => elem.dataset.text === normalizedText);

  if (existingElem) {
    const existingTimestamp = existingElem.dataset.timestamp;
    const newTimestamp = timestamp != null ? String(timestamp) : '';
    const isSameTimestamp = existingTimestamp === newTimestamp
      || (existingTimestamp && newTimestamp && Math.abs(parseFloat(existingTimestamp) - parseFloat(newTimestamp)) < 2);

    if (isSameTimestamp) {
      existingElem.classList.remove('historyElem--highlight');
      void existingElem.offsetWidth;
      existingElem.classList.add('historyElem--highlight');
      existingElem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
  }

  const historyElem = document.createElement('div');

  historyElem.classList.add('historyElem');
  historyElem.dataset.text = normalizedText;
  historyElem.dataset.translation = translation;
  historyElem.dataset.timestamp = timestamp ?? '';
  historyElem.dataset.sourceUrl = sourceUrl ?? '';

  updateHistoryElement(historyElem, {
    text: normalizedText,
    translation,
  });

  historyElem.addEventListener('click', (e) => {
    if (e.target.closest('.speakerButton')) return;

    if (e.target.classList.contains('historyTimestamp')) {
      const ts = historyElem.dataset.timestamp;
      const url = historyElem.dataset.sourceUrl;
      if (ts) {
        seekFromSidebar(parseFloat(ts), url);
      }
      return;
    }

    translateList(e.target);
    const { text, translation, timestamp, sourceUrl } = historyElem.dataset;
    openMenu({
      text,
      translation,
      timestamp: timestamp ? parseFloat(timestamp) : null,
      sourceUrl: sourceUrl || null,
    });
  });

  historyElem.addEventListener('mouseover', () => {
    clearTimeout(_translatedListHideTimeout);
    translateList(historyElem.querySelector('span:not(.historyTimestamp)'));

    const translatedList = createTranslatedList();

    translatedList.classList.remove('is-hidden');

    const sidebar = document.querySelector('.double-subtitles-sidebar');
    const sidebarRect = sidebar ? sidebar.getBoundingClientRect() : null;
    const elemRect = historyElem.getBoundingClientRect();
    const elemCenterY = elemRect.top + elemRect.height / 2;

    translatedList.style.right = 'auto';
    translatedList.style.transform = 'none';

    if (sidebarRect) {
      translatedList.style.left = `${sidebarRect.left}px`;
      translatedList.style.transform = 'translateX(-100%)';
    } else {
      translatedList.style.left = `${elemRect.left}px`;
      translatedList.style.transform = 'translateX(-100%)';
    }

    // Position vertically centered on the item
    // Clamping to viewport happens in clampTranslatedListToViewport()
    // which is called from showTranslatedList() after content is populated
    translatedList.style.top = `${elemCenterY}px`;
    translatedList.style.transform += ' translateY(-50%)';
  });

  historyElem.addEventListener('mouseleave', (e) => {
    const related = e.relatedTarget;
    if (related && (related.closest('.translatedList') || related.closest('.historyElem'))) {
      return;
    }

    _translatedListHideTimeout = setTimeout(() => {
      document.querySelector('.translatedList')
        ?.classList.add('is-hidden');
    }, 150);
  });

  historyList.appendChild(historyElem);

  saveHistoryToSession(historyList);
  scrollSidebarToBottom();
}

function updateHistoryElement(historyElem, { text, translation }) {
  historyElem.dataset.text = text;
  historyElem.dataset.translation = translation;

  const ts = historyElem.dataset.timestamp;
  const formattedTime = ts ? formatTimestamp(parseFloat(ts)) : '';

  historyElem.textContent = '';

  if (formattedTime) {
    const topRow = document.createElement('div');
    topRow.classList.add('historyTopRow');

    const timestampSpan = document.createElement('span');
    timestampSpan.classList.add('historyTimestamp');
    timestampSpan.textContent = formattedTime;
    topRow.appendChild(timestampSpan);

    const speakerBtn = window.createSpeakerButton(text, { inline: true });
    speakerBtn.classList.add('historySpeakerButton');
    topRow.appendChild(speakerBtn);

    const slowBtn = window.createSlowSpeakerButton(text, { inline: true });
    slowBtn.classList.add('historySpeakerButton');
    topRow.appendChild(slowBtn);

    historyElem.appendChild(topRow);
  } else {
    const topRow = document.createElement('div');
    topRow.classList.add('historyTopRow');

    const speakerBtn = window.createSpeakerButton(text, { inline: true });
    speakerBtn.classList.add('historySpeakerButton');
    topRow.appendChild(speakerBtn);

    const slowBtn = window.createSlowSpeakerButton(text, { inline: true });
    slowBtn.classList.add('historySpeakerButton');
    topRow.appendChild(slowBtn);

    historyElem.appendChild(topRow);
  }

  const textSpan = document.createElement('span');
  textSpan.textContent = text;
  historyElem.appendChild(textSpan);

  const translationSpan = document.createElement('span');
  translationSpan.textContent = translation;
  historyElem.appendChild(translationSpan);

  if (window.options && window.options.sidebarFontSize) {
    historyElem.style.fontSize = `${window.options.sidebarFontSize}px`;
    const spans = historyElem.querySelectorAll('span:not(.historyTimestamp)');
    spans.forEach((span) => {
      span.style.fontSize = `${window.options.sidebarFontSize}px`;
    });
  }
}

function saveHistoryToSession(historyList) {
  const items = Array.from(historyList.querySelectorAll('.historyElem')).map((elem) => ({
    text: elem.dataset.text,
    translation: elem.dataset.translation,
    timestamp: elem.dataset.timestamp || null,
    sourceUrl: elem.dataset.sourceUrl || null,
  }));
  sessionStorage.setItem('double-subtitles-history', JSON.stringify(items));
}

function scrollSidebarToBottom() {
  const history = document.querySelector('.history');

  if (history) {
    history.scrollTop = history.scrollHeight;
  }
}

function preparePageForSidebar() {
  if (window.STREAMING_PLATFORM === 'amazon') {
    return document.querySelector('#dv-web-player') || document.body;
  }

  if (window.STREAMING_PLATFORM === 'disney') {
    return document.querySelector('.video_view--theater') || document.body;
  }

  if (window.STREAMING_PLATFORM === 'youtube') {
    return document.querySelector('body');
  }

  if (window.STREAMING_PLATFORM === 'twitch') {
    return document.body;
  }

  if (window.STREAMING_PLATFORM === 'hbo') {
    // TODO: find the actual HBO Max app/player container if a tighter mount point is needed.
    return document.body;
  }

  if (window.STREAMING_PLATFORM === 'hulu') {
    // TODO: find the actual Hulu app/player container if a tighter mount point is needed.
    return document.body;
  }

  const videoContainer = document.querySelector('.watch-video');

  if (videoContainer) {
    videoContainer.style.width = '80%';
  }

  return document.body;
}

function createSidebar() {
  const sidebar = document.createElement('div');
  sidebar.classList.add('double-subtitles-sidebar');

  if (window.STREAMING_PLATFORM === 'netflix') {
    sidebar.style.position = 'absolute';
    sidebar.style.top = 0;
    sidebar.style.right = 0;
  }

  if (window.STREAMING_PLATFORM === 'youtube') {
    sidebar.style.position = 'fixed';
    sidebar.style.top = 0;
    sidebar.style.right = 0;
    sidebar.style.height = '100vh';
  }

  if (window.STREAMING_PLATFORM === 'twitch') {
    sidebar.style.position = 'relative';
    sidebar.style.height = '100vh';
    sidebar.style.flexShrink = '0';
  }

  if (window.STREAMING_PLATFORM === 'disney' && !document.querySelector('.video_view--theater')) {
    sidebar.style.position = 'fixed';
    sidebar.style.top = 0;
    sidebar.style.right = 0;
    sidebar.style.height = '100vh';
  }

  if (window.STREAMING_PLATFORM === 'hbo') {
    sidebar.style.position = 'fixed';
    sidebar.style.top = 0;
    sidebar.style.right = 0;
    sidebar.style.height = '100vh';
  }

  if (window.STREAMING_PLATFORM === 'hulu') {
    sidebar.style.position = 'fixed';
    sidebar.style.top = 0;
    sidebar.style.right = 0;
    sidebar.style.height = '100vh';
  }

  // Set initial width from options
  if (window.options && window.options.sidebarWidth) {
    sidebar.style.width = window.options.sidebarWidth;
  }

  if (window.options && window.options.showSidebar !== undefined) {
    if (!window.options.showSidebar) {
      sidebar.classList.add('hidden');
      sidebar.style.display = 'none';
    } else {
      sidebar.style.display = 'flex';
    }
  }

  // Add resize handle
  const resizeHandle = document.createElement('div');
  resizeHandle.classList.add('sidebar-resize-handle');
  sidebar.appendChild(resizeHandle);

  // Add resize functionality
  makeSidebarResizable(sidebar, resizeHandle);

  return sidebar;
}

function makeSidebarResizable(sidebar, resizeHandle) {
  let isResizing = false;
  let startX, startWidth;

  function startResize(e) {
    isResizing = true;
    startX = e.clientX;
    startWidth = parseInt(getComputedStyle(sidebar).width, 10);

    resizeHandle.classList.add('resizing');
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  }

  function doResize(e) {
    if (!isResizing) return;

    const deltaX = e.clientX - startX;
    const newWidth = startWidth - deltaX; // Subtract because sidebar is on the right

    // Apply min/max constraints
    const minWidth = 200;
    const maxWidth = window.innerWidth * 0.5;
    const constrainedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));

    sidebar.style.width = `${constrainedWidth}px`;

    // Update toggle button position
    const toggleBtn = document.querySelector('.sidebar-toggle-btn');
    if (toggleBtn) {
      positionToggleButton();
    }

    // Adjust content width for Netflix
    if (window.STREAMING_PLATFORM === 'netflix') {
      const videoContainer = document.querySelector('.watch-video');
      if (videoContainer) {
        const contentWidth = 100 - (constrainedWidth / window.innerWidth * 100);
        videoContainer.style.width = `${contentWidth}%`;
      }
    }

    if (window.STREAMING_PLATFORM === 'youtube') {
      adjustYoutubeAppWidth(true, constrainedWidth);
    }

    if (window.STREAMING_PLATFORM === 'twitch') {
      adjustTwitchAppWidth(true, constrainedWidth);
    }

    if (['disney', 'hbo', 'hulu'].includes(window.STREAMING_PLATFORM)) {
      adjustPlayerAppWidth(true, constrainedWidth);
    }
  }

  function stopResize() {
    if (!isResizing) return;

    isResizing = false;
    resizeHandle.classList.remove('resizing');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';

    // Save the new width
    const newWidth = sidebar.style.width;
    if (window.options && newWidth) {
      window.options.sidebarWidth = newWidth;
      chrome.storage.sync.set({
        options: window.options,
      });
    }
  }

  function handleWindowResize() {
    // Ensure sidebar width is within constraints after window resize
    const currentWidth = parseInt(getComputedStyle(sidebar).width, 10);
    const maxWidth = window.innerWidth * 0.5;

    if (currentWidth > maxWidth) {
      sidebar.style.width = `${maxWidth}px`;
      if (window.options) {
        window.options.sidebarWidth = sidebar.style.width;
        chrome.storage.sync.set({
          options: window.options,
        });
      }
    }
  }

  // Add event listeners
  resizeHandle.addEventListener('mousedown', startResize);
  document.addEventListener('mousemove', doResize);
  document.addEventListener('mouseup', stopResize);
  window.addEventListener('resize', handleWindowResize);

  // Prevent text selection during resize
  resizeHandle.addEventListener('selectstart', (e) => e.preventDefault());
}

// The toggle sits on the sidebar's inner edge. Streaming sites lay the sidebar
// out differently (right edge on most, left on Disney+), so read the real side
// instead of assuming the right. Mirrored for the left side in CSS.
function positionToggleButton() {
  const sidebar = document.querySelector('.double-subtitles-sidebar');
  const toggleBtn = document.querySelector('.sidebar-toggle-btn');

  if (!sidebar || !toggleBtn) {
    return;
  }

  const rect = sidebar.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const isHidden = sidebar.classList.contains('hidden') || rect.width === 0;

  if (!isHidden) {
    toggleBtn.dataset.side = rect.left + rect.width / 2 < viewportWidth / 2 ? 'left' : 'right';
  }

  const onLeft = toggleBtn.dataset.side === 'left';

  toggleBtn.classList.toggle('sidebar-toggle-btn--left', onLeft);

  if (onLeft) {
    toggleBtn.style.right = 'auto';
    toggleBtn.style.left = isHidden ? '0' : `${rect.right}px`;
  } else {
    toggleBtn.style.left = 'auto';
    toggleBtn.style.right = isHidden ? '0' : `${viewportWidth - rect.left}px`;
  }
}

function showSidebar() {
  const sidebar = document.querySelector('.double-subtitles-sidebar');
  const toggleBtn = document.querySelector('.sidebar-toggle-btn');
  if (sidebar) {
    sidebar.classList.remove('hidden');
    sidebar.style.display = 'flex';
    adjustContentWidth(true);
  }
  if (toggleBtn) {
    positionToggleButton();
    toggleBtn.textContent = '›';
  }
}

function hideSidebar() {
  const sidebar = document.querySelector('.double-subtitles-sidebar');
  const toggleBtn = document.querySelector('.sidebar-toggle-btn');
  if (sidebar) {
    sidebar.classList.add('hidden');
    sidebar.style.display = 'none';
    adjustContentWidth(false);
  }
  if (toggleBtn) {
    positionToggleButton();
    toggleBtn.textContent = '‹';
  }
}

function toggleSidebar(show) {
  if (show) {
    showSidebar();
  } else {
    hideSidebar();
  }
}

function adjustContentWidth(sidebarVisible) {
  if (window.STREAMING_PLATFORM === 'netflix') {
    const videoContainer = document.querySelector('.watch-video');
    if (videoContainer) {
      if (sidebarVisible) {
        const sidebar = document.querySelector('.double-subtitles-sidebar');
        if (sidebar) {
          const sidebarWidth = parseInt(getComputedStyle(sidebar).width, 10);
          const contentWidth = 100 - (sidebarWidth / window.innerWidth * 100);
          videoContainer.style.width = `${contentWidth}%`;
        } else {
          videoContainer.style.width = '80%';
        }
      } else {
        videoContainer.style.width = '100%';
      }
    }
  }

  if (window.STREAMING_PLATFORM === 'amazon') {
    // Amazon uses flexbox, so the sidebar visibility is handled by display property
    // No additional width adjustment needed
  }

  if (['disney', 'hbo', 'hulu'].includes(window.STREAMING_PLATFORM)) {
    const sidebar = document.querySelector('.double-subtitles-sidebar');
    const sidebarWidth = sidebarVisible && sidebar
      ? parseInt(getComputedStyle(sidebar).width, 10)
      : 0;

    adjustPlayerAppWidth(sidebarVisible, sidebarWidth);
  }

  if (window.STREAMING_PLATFORM === 'youtube') {
    const sidebar = document.querySelector('.double-subtitles-sidebar');
    const sidebarWidth = sidebarVisible && sidebar
      ? parseInt(getComputedStyle(sidebar).width, 10)
      : 0;

    adjustYoutubeAppWidth(sidebarVisible, sidebarWidth);
  }

  if (window.STREAMING_PLATFORM === 'twitch') {
    const sidebar = document.querySelector('.double-subtitles-sidebar');
    const sidebarWidth = sidebarVisible && sidebar
      ? parseInt(getComputedStyle(sidebar).width, 10)
      : 0;

    adjustTwitchAppWidth(sidebarVisible, sidebarWidth);
  }
}

// These players are taken out of the document flow, so the fixed sidebar would
// cover them. Narrow the app root (the body child holding the player) instead.
function getPlayerAppRoot() {
  const anchor = window.STREAMING_PLATFORM === 'disney'
    ? document.querySelector('disney-web-player')
    : document.querySelector('video');

  return anchor?.closest('body > *') ?? null;
}

// Remember the element we narrowed: after SPA navigation the player (and the
// anchor used to find the root) may already be gone when the sidebar is removed,
// which would leave the page stuck at the narrowed width.
let narrowedPlayerRoot = null;

function resetPlayerRootStyles(root) {
  root.style.width = '';
  root.style.height = '';
  root.style.contain = '';
}

function adjustPlayerAppWidth(sidebarVisible, sidebarWidth = 0) {
  const narrow = sidebarVisible && sidebarWidth > 0;
  const root = narrow ? getPlayerAppRoot() : narrowedPlayerRoot;

  if (!root) {
    return;
  }

  if (narrowedPlayerRoot && narrowedPlayerRoot !== root) {
    resetPlayerRootStyles(narrowedPlayerRoot);
  }

  if (!narrow) {
    resetPlayerRootStyles(root);
    narrowedPlayerRoot = null;
    return;
  }

  root.style.width = `calc(100% - ${sidebarWidth}px)`;

  // Layout containment makes the root the containing block for position:fixed
  // descendants, so the player's fixed controls and overlays shrink with it
  // instead of staying full-viewport underneath the sidebar. Unlike a transform
  // it creates no compositor layer, which can blank DRM video.
  root.style.contain = 'layout';

  // The player's fixed layers (video, controls) are sized against this box.
  // With only fixed children the root would have no height of its own, which
  // collapses them to nothing (black video), so give it the full viewport height.
  root.style.height = '100vh';

  narrowedPlayerRoot = root;
}

window.addEventListener('resize', () => {
  const sidebar = document.querySelector('.double-subtitles-sidebar');

  if (
    ['disney', 'hbo', 'hulu'].includes(window.STREAMING_PLATFORM)
    && sidebar
    && !sidebar.classList.contains('hidden')
  ) {
    adjustPlayerAppWidth(true, parseInt(getComputedStyle(sidebar).width, 10));
    positionToggleButton();
  }
});

function adjustYoutubeAppWidth(sidebarVisible, sidebarWidth = 0) {
  const ytdApp = document.querySelector('ytd-app');
  const mastheadContainer = document.querySelector('#masthead-container');

  if (sidebarVisible && sidebarWidth > 0) {
    if (ytdApp) {
      ytdApp.style.width = `calc(100% - ${sidebarWidth}px)`;
    }

    if (mastheadContainer) {
      mastheadContainer.style.width = `calc(100% - ${sidebarWidth}px)`;
    }
  } else {
    if (ytdApp) {
      ytdApp.style.width = '';
    }

    if (mastheadContainer) {
      mastheadContainer.style.width = '';
    }
  }
}

function adjustTwitchAppWidth(sidebarVisible, sidebarWidth = 0) {
  const body = document.body;
  const rootDiv = document.querySelector('#root');

  if (sidebarVisible && sidebarWidth > 0) {
    body.style.display = 'flex';
    body.style.flexDirection = 'row';
    body.style.overflow = 'hidden';
    if (rootDiv) {
      rootDiv.style.flex = '1';
      rootDiv.style.minWidth = '0';
      rootDiv.style.overflow = 'auto';
    }
  } else {
    body.style.display = '';
    body.style.flexDirection = '';
    body.style.overflow = '';
    if (rootDiv) {
      rootDiv.style.flex = '';
      rootDiv.style.minWidth = '';
      rootDiv.style.overflow = '';
    }
  }
}

function updateSidebarFontSize(fontSize) {
  const sidebar = document.querySelector('.double-subtitles-sidebar');
  if (sidebar) {
    const textElements = sidebar.querySelectorAll(
      '.historyTitle, .search-input, .historyElem, .historyElem span:not(.historyTimestamp)'
    );
    textElements.forEach(element => {
      element.style.fontSize = `${fontSize}px`;
    });

    if (window.options) {
      window.options.sidebarFontSize = fontSize;
    }
  }
}

function seekFromSidebar(timestamp, sourceUrl) {
  if (timestamp == null || isNaN(timestamp)) return;

  const isSamePage = !sourceUrl || (() => {
    try {
      const current = new URL(window.location.href);
      const source = new URL(sourceUrl);

      if (window.STREAMING_PLATFORM === 'youtube') {
        if (current.pathname.startsWith('/shorts/') || source.pathname.startsWith('/shorts/')) {
          return current.origin + current.pathname === source.origin + source.pathname;
        }

        const currentVideoId = current.searchParams.get('v');
        const sourceVideoId = source.searchParams.get('v');

        return current.origin === source.origin
          && current.pathname === source.pathname
          && currentVideoId
          && currentVideoId === sourceVideoId;
      }

      return current.origin + current.pathname === source.origin + source.pathname;
    } catch {
      return false;
    }
  })();

  if (isSamePage) {
    if (window.seekVideoToTime) {
      window.seekVideoToTime(timestamp);
      return;
    }

    const video = document.querySelector('video');
    if (video) {
      video.currentTime = timestamp;
      return;
    }
  }

  if (sourceUrl) {
    let targetUrl = sourceUrl;
    if (window.STREAMING_PLATFORM === 'netflix') {
      try {
        const parsed = new URL(sourceUrl);
        targetUrl = `${parsed.origin}${parsed.pathname}`;
      } catch {
        targetUrl = sourceUrl;
      }
    }

    // History entries can be shaped by the page, so never ask the service worker
    // to open something outside the streaming hosts we support.
    if (!window.isSafeSourceUrl?.(targetUrl)) {
      return;
    }

    chrome.runtime.sendMessage({
      message: 'seekOnSourcePage',
      payload: { sourceUrl: targetUrl, timestamp },
    }, () => chrome.runtime.lastError);
  }
}

// Export functions for use in other files
window.showSidebar = showSidebar;
window.hideSidebar = hideSidebar;
window.toggleSidebar = toggleSidebar;
window.createSidebarWithHistory = createSidebarWithHistory;
window.updateSidebarFontSize = updateSidebarFontSize;
