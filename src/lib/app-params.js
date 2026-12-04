var isNode = typeof window === 'undefined';
var windowObj = isNode ? { localStorage: new Map() } : window;
var storage = windowObj.localStorage;

var toSnakeCase = (str) => {
	return str.replace(/([A-Z])/g, '_$1').toLowerCase();
}

var getAppParamValue = (paramName, { defaultValue = undefined, removeFromUrl = false } = {}) => {
	if (isNode) {
		return defaultValue;
	}
	var storageKey = `base44_${toSnakeCase(paramName)}`;
	var urlParams = new URLSearchParams(window.location.search);
	var searchParam = urlParams.get(paramName);

	// Prefer fragment (#) delivery: hash is never sent to the server, so the
	// token cannot appear in server access logs or Referer headers.
	var hashParams = new URLSearchParams(window.location.hash.slice(1));
	var hashParam = hashParams.get(paramName);
	if (hashParam) {
		hashParams.delete(paramName);
		var cleanHash = hashParams.toString() ? '#' + hashParams.toString() : '';
		window.history.replaceState({}, document.title,
			`${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ''}${cleanHash}`);
		storage.setItem(storageKey, hashParam);
		return hashParam;
	}

	if (removeFromUrl) {
		urlParams.delete(paramName);
		var newUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ""
			}${window.location.hash}`;
		window.history.replaceState({}, document.title, newUrl);
	}
	if (searchParam) {
		storage.setItem(storageKey, searchParam);
		return searchParam;
	}
	if (defaultValue) {
		storage.setItem(storageKey, defaultValue);
		return defaultValue;
	}
	var storedValue = storage.getItem(storageKey);
	if (storedValue) {
		return storedValue;
	}
	return null;
}

var getAppParams = () => {
	if (getAppParamValue("clear_access_token") === 'true') {
		storage.removeItem('base44_access_token');
		storage.removeItem('token');
	}
	return {
		appId: getAppParamValue("app_id", { defaultValue: import.meta.env.VITE_BASE44_APP_ID }),
		token: getAppParamValue("access_token", { removeFromUrl: true }),
		fromUrl: getAppParamValue("from_url", { defaultValue: window.location.href }),
		functionsVersion: getAppParamValue("functions_version", { defaultValue: import.meta.env.VITE_BASE44_FUNCTIONS_VERSION }),
		appBaseUrl: getAppParamValue("app_base_url", { defaultValue: import.meta.env.VITE_BASE44_APP_BASE_URL }),
	}
}


export const appParams = {
	...getAppParams()
}
