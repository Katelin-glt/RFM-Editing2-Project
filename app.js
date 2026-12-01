(() => {
  document.documentElement.classList.add('js-audio');
  let active = null;
  const timeText = seconds => {
    const value = Math.floor(seconds);
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  };
  const resize = new ResizeObserver(entries => {
    entries.forEach(({ target }) => target.drawWave());
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelectorAll('.track').forEach(track => {
    const audio = track.querySelector('audio');
    const button = track.querySelector('.play');
    const seek = track.querySelector('.seek');
    const wave = track.querySelector('.wave');
    const time = track.querySelector('.time');
    const title = audio.getAttribute('aria-label');
    const peaks = wave.dataset.peaks.split(',').map(Number);
    const ours = track.classList.contains('ours');
    const ctx = wave.getContext('2d');
    let pendingSeek = null;
    let frame = 0;
    let drawing;

    function prepareWave() {
      const width = wave.clientWidth;
      const height = wave.clientHeight;
      const ratio = window.devicePixelRatio || 1;
      if (!width || !height) return;
      if (drawing && drawing.width === width && drawing.height === height && drawing.ratio === ratio) return drawing;
      wave.width = Math.round(width * ratio);
      wave.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const bars = new Path2D();
      const count = Math.max(1, Math.min(peaks.length, Math.floor(width / 2.6)));
      const step = width / count;
      for (let i = 0; i < count; i++) {
        const start = Math.floor(i * peaks.length / count);
        const end = Math.floor((i + 1) * peaks.length / count);
        const peak = Math.max(...peaks.slice(start, end));
        const half = 0.6 + peak / 100 * (height / 2 - 3);
        const x = (i + .5) * step;
        bars.moveTo(x, height / 2 - half);
        bars.lineTo(x, height / 2 + half);
      }
      const gradient = colors => {
        const fill = ctx.createLinearGradient(0, 0, width, 0);
        colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
        return fill;
      };
      drawing = {
        width, height, ratio, bars, weight: Math.max(1.2, Math.min(2.8, step * .6)),
        unplayed: gradient(ours ? ['#a998dc', '#886ad6', '#909cf1'] : ['#98a6c5', '#858eba', '#a491c7']),
        played: gradient(ours ? ['#345fe6', '#6338c8', '#973fdb'] : ['#237aa7', '#4b57ba', '#7451b2']),
      };
      return drawing;
    }

    wave.drawWave = (seconds = Number(seek.value)) => {
      const layout = prepareWave();
      if (!layout) return;
      const { width, height, bars, weight, unplayed, played } = layout;
      const progress = Math.min(1, Math.max(0, seconds / Number(seek.max)));
      const x = width * progress;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#a19bb633';
      ctx.fillRect(0, height / 2, width, 1);
      ctx.lineCap = 'round';
      ctx.lineWidth = weight;
      ctx.strokeStyle = unplayed;
      ctx.stroke(bars);
      if (x > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, x, height);
        ctx.clip();
        ctx.strokeStyle = played;
        ctx.stroke(bars);
        ctx.restore();
        if (x < width) {
          ctx.fillStyle = '#6d56d433';
          ctx.fillRect(x - 2, 2, 4, height - 4);
          ctx.fillStyle = '#5943b6';
          ctx.fillRect(x - .65, 2, 1.3, height - 4);
        }
      }
    };
    resize.observe(wave);

    function selectTrack() {
      if (active === audio) return;
      active?.pause();
      active = audio;
    }
    function animateWave() {
      wave.drawWave(audio.currentTime);
      frame = requestAnimationFrame(animateWave);
    }
    function syncState() {
      const playing = !audio.paused && !audio.ended;
      if (playing) selectTrack();
      cancelAnimationFrame(frame);
      if (playing && !reducedMotion.matches) frame = requestAnimationFrame(animateWave);
      else wave.drawWave();
      track.dataset.playing = String(playing);
      button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${title}`);
      if (playing || audio.currentTime > 0) time.textContent = timeText(audio.currentTime);
    }
    function syncTime() {
      if (pendingSeek !== null) return;
      seek.value = String(audio.currentTime);
      if (!audio.paused || audio.currentTime > 0) time.textContent = timeText(audio.currentTime);
      seek.setAttribute('aria-valuetext', timeText(audio.currentTime));
      wave.drawWave();
    }
    button.addEventListener('click', async () => {
      if (!audio.paused) {
        audio.pause();
        return;
      }
      selectTrack();
      if (audio.ended) audio.currentTime = 0;
      try {
        await audio.play();
      } catch (error) {
        if (error.name !== 'AbortError') {
          track.classList.add('native-player');
          audio.focus();
        }
      }
    });
    seek.addEventListener('input', () => {
      const seconds = Number(seek.value);
      if (!active || active.paused) selectTrack();
      if (audio.readyState) audio.currentTime = seconds;
      else {
        pendingSeek = seconds;
        audio.preload = 'metadata';
      }
      time.textContent = timeText(seconds);
      seek.setAttribute('aria-valuetext', timeText(seconds));
      wave.drawWave();
    });
    audio.addEventListener('loadedmetadata', () => {
      seek.max = String(audio.duration);
      if (pendingSeek !== null) {
        audio.currentTime = pendingSeek;
        pendingSeek = null;
      }
      syncTime();
    });
    ['play', 'pause', 'ended'].forEach(name => audio.addEventListener(name, syncState));
    audio.addEventListener('seeked', syncTime);
    audio.addEventListener('timeupdate', syncTime);
  });

  const buttons = [...document.querySelectorAll('[data-filter]')];
  const cases = [...document.querySelectorAll('.cases .case')];
  let task = 'all';
  function applyFilter() {
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === task)));
    cases.forEach(item => {
      item.hidden = task !== 'all' && item.dataset.task !== task;
      if (item.hidden) item.querySelectorAll('audio').forEach(audio => audio.pause());
    });
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    task = button.dataset.filter;
    applyFilter();
  }));
  document.querySelectorAll('details').forEach(item => item.addEventListener('toggle', () => {
    if (!item.open) item.querySelectorAll('audio').forEach(audio => audio.pause());
  }));
  function revealCase(hash) {
    if (!/^#case-\d+$/.test(hash)) return;
    const item = document.getElementById(hash.slice(1));
    if (!item) return;
    if (item.hidden) {
      task = 'all';
      applyFilter();
    }
    item.open = true;
    requestAnimationFrame(() => item.scrollIntoView({ block: 'start' }));
  }
  window.addEventListener('hashchange', () => revealCase(location.hash));
  revealCase(location.hash);
})();
