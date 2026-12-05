// pages/redirect.js
// Releases Chromium's automatic Omnibox focus lock on chrome://newtab by performing
// an instant internal extension navigation to newtab.html.
window.location.replace("newtab.html?focus=1");
