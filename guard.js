// Runs before anything else: always the encrypted address, and never inside someone else's page.
if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) location.replace('https:' + location.href.slice(5));
if (top !== self) { document.documentElement.hidden = true; try { top.location = location.href; } catch {} throw new Error('framed'); }
