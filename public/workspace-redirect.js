const tabs = new Set(['#projects', '#composition', '#color-studio', '#recipe', '#inventory', '#moodboard', '#du-an-luu-tru', '#photo-editor', '#chinh-sua-anh', '#video-studio', '#chinh-sua-video']);
location.replace('/' + (tabs.has(location.hash) ? location.hash : ''));
