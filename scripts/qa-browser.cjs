const playwright = require('playwright');
const browserName = process.env.XIANGQI_QA_BROWSER || 'chromium';
if (!['chromium', 'webkit', 'firefox'].includes(browserName)) {
  throw new Error(`Unknown XIANGQI_QA_BROWSER: ${browserName}. Use chromium, webkit, or firefox.`);
}

// Playwright cannot emulate a mobile Firefox: it refuses `isMobile`. The phone
// passes still run there at phone sizes with touch, without the mobile flag.
function withoutMobile(options) {
  if (!options || !('isMobile' in options)) return options;
  const { isMobile: _isMobile, ...rest } = options;
  return rest;
}

function desktopOnly(type) {
  return new Proxy(type, {
    get(target, property, receiver) {
      if (property === 'launch') {
        return async (...args) => {
          const browser = await target.launch(...args);
          const newContext = browser.newContext.bind(browser);
          const newPage = browser.newPage.bind(browser);
          browser.newContext = options => newContext(withoutMobile(options));
          browser.newPage = options => newPage(withoutMobile(options));
          return browser;
        };
      }
      if (property === 'launchPersistentContext') {
        return (directory, options) => target.launchPersistentContext(directory, withoutMobile(options));
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

const type = playwright[browserName];
module.exports = { browserType: browserName === 'firefox' ? desktopOnly(type) : type };
