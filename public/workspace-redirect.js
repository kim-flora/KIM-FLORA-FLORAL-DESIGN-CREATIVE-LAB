const tabs = new Set(['#projects', '#composition', '#color-studio', '#recipe', '#inventory', '#moodboard', '#du-an-luu-tru']);
location.replace('/' + (tabs.has(location.hash) ? location.hash : ''));
