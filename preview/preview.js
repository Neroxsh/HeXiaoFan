const content = document.querySelector('.preview-content');
const tabs = document.querySelector('.preview-tabs');
const title = document.querySelector('.preview-title');
const back = document.querySelector('.preview-back');
const dialog = document.querySelector('.preview-dialog');
const toast = document.querySelector('.preview-toast');
const paths = [];
const tabInstances = new Map();
const parsed = new Map();
const expressions = new Map();
const modules = new Map();
let project;
let toastTimer;
let renderPending = false;

function prompt(title, message, choices) {
  const heading = document.createElement('strong');
  heading.textContent = title;
  const description = document.createElement('p');
  description.textContent = message;
  dialog.replaceChildren(heading);
  if (message) dialog.append(description);
  for (const [label, action] of choices) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => { dialog.close(); action(); };
    dialog.append(button);
  }
  dialog.showModal();
}

const files = new Map();
async function localRequest(url, options) {
  const response = await fetch(url, options);
  const value = await response.json();
  if (!response.ok || value?.error) throw Error(value?.error || '请求失败');
  return value;
}

const wx = {
  preview: true,
  cloud: {
    async callFunction({ data }) {
      const result = await localRequest('/community', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
      });
      return { result };
    },
    uploadFile({ cloudPath, filePath }) {
      const file = files.get(filePath);
      if (!file) throw Error('请重新选择照片');
      return localRequest('/upload?path=' + encodeURIComponent(cloudPath), { method: 'POST', body: file })
        .finally(() => files.delete(filePath));
    }
  },
  chooseMedia({ success, fail }) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return fail({ errMsg: 'cancel' });
      if (file.size > 8 * 1024 * 1024) return fail({ errMsg: '文件超过 8 MB' });
      const url = URL.createObjectURL(file);
      files.set(url, file);
      success({ tempFiles: [{ tempFilePath: url }] });
    };
    input.addEventListener('cancel', () => fail({ errMsg: 'cancel' }));
    input.click();
  },
  redirectTo(options) {
    paths.pop();
    this.navigateTo(options);
  },
  getStorageSync(key) { return JSON.parse(localStorage.getItem(key)) ?? ''; },
  setStorageSync(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
  showActionSheet({ itemList, success }) {
    prompt('请选择', '', [...itemList.map((item, tapIndex) => [item, () => success({ tapIndex })]), ['取消', () => {}]]);
  },
  showModal({ title, content, confirmText, success }) {
    prompt(title, content, [[confirmText, () => success({ confirm: true })], ['取消', () => success({ confirm: false })]]);
  },
  showToast({ title }) {
    toast.textContent = title;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 1900);
  },
  navigateTo({ url }) {
    const target = new URL(url, location.href);
    openPage(target.pathname.slice(1), Object.fromEntries(target.searchParams));
  },
  navigateBack() {
    if (paths.length < 2) return;
    paths.pop();
    paths.at(-1).instance.onShow?.();
    content.scrollTop = 0;
    render();
  },
  pageScrollTo({ scrollTop }) { content.scrollTop = scrollTop; }
};

function loadModule(path, Page) {
  if (!Page && modules.has(path)) return modules.get(path);
  const module = { exports: {} };
  const require = (id) => {
    const absolute = new URL(id, new URL(path, location.origin)).pathname.slice(1).replace(/\.js$/, '');
    return loadModule(absolute);
  };
  new Function('require', 'module', 'Page', 'wx', project.modules[path])(require, module, Page, wx);
  if (!Page) modules.set(path, module.exports);
  return module.exports;
}

function makePage(path) {
  let instance;
  loadModule(path, (definition) => {
    instance = {
      ...definition,
      data: structuredClone(definition.data),
      setData(changes) {
        for (const [key, value] of Object.entries(changes)) {
          const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
          const parent = parts.slice(0, -1).reduce((data, part) => data[part], this.data);
          parent[parts.at(-1)] = value;
        }
        scheduleRender();
      }
    };
  });
  return instance;
}

function openPage(path, options = {}, isTab = false) {
  if (!project.pages[path]) return;
  let instance = tabInstances.get(path);
  if (!instance) {
    instance = makePage(path);
    if (isTab) tabInstances.set(path, instance);
    instance.onLoad?.(options);
  }
  if (isTab) paths.length = 0;
  paths.push({ path, instance });
  instance.onShow?.();
  content.scrollTop = 0;
  render();
}

function evaluate(expression, scope) {
  if (!expressions.has(expression)) {
    // Expressions come from the project's local WXML, never from form values.
    expressions.set(expression, new Function('scope', 'with (scope) { return (' + expression + '); }'));
  }
  return expressions.get(expression)(scope);
}

function interpolate(source, scope) {
  return source.replace(/\{\{([\s\S]+?)\}\}/g, (_, expression) => evaluate(expression, scope) ?? '');
}

function bound(node, name, scope) {
  const value = node.getAttribute(name);
  return evaluate(value.replace(/^\{\{|\}\}$/g, ''), scope);
}

function renderChildren(parent, node, scope, instance) {
  let matched = false;
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      parent.append(interpolate(child.textContent, scope));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    if (child.hasAttribute('wx:else')) {
      if (!matched) appendNode(parent, child, scope, instance);
      continue;
    }
    matched = child.hasAttribute('wx:if') && Boolean(bound(child, 'wx:if', scope));
    if (child.hasAttribute('wx:if') && !matched) continue;
    if (child.hasAttribute('wx:for')) {
      (bound(child, 'wx:for', scope) || []).forEach((item, index) => {
        appendNode(parent, child, { ...scope, item, index }, instance);
      });
    } else {
      appendNode(parent, child, scope, instance);
    }
  }
}

function wire(element, event, handler, instance, source = element) {
  element.addEventListener(event, (domEvent) => {
    if (event === 'submit') domEvent.preventDefault();
    instance[handler]({
      detail: { value: element.value },
      currentTarget: { dataset: { ...source.dataset } }
    });
  });
}

function addPicker(element, node, scope, instance) {
  const date = node.getAttribute('mode') === 'date';
  const control = document.createElement(date ? 'input' : 'select');
  if (date) {
    control.type = 'date';
    control.min = interpolate(node.getAttribute('start') || '', scope);
    control.max = interpolate(node.getAttribute('end') || '', scope);
    control.addEventListener('click', () => control.showPicker?.());
  } else {
    for (const [index, label] of (bound(node, 'range', scope) || []).entries()) {
      control.append(new Option(label, String(index)));
    }
  }
  control.value = interpolate(node.getAttribute('value') || '', scope);
  control.className = 'preview-picker-control';
  control.setAttribute('aria-label', element.textContent.trim());
  element.classList.add('preview-picker');
  wire(control, 'change', node.getAttribute('bindchange'), instance);
  element.append(control);
}

function appendNode(parent, node, scope, instance) {
  const tag = node.localName;
  if (tag === 'block') {
    renderChildren(parent, node, scope, instance);
    return;
  }
  const element = document.createElement({ view: 'div', text: 'span', image: 'img', picker: 'div' }[tag] || tag);
  if (tag === 'button') element.type = node.getAttribute('form-type') === 'submit' ? 'submit' : 'button';
  const events = { bindtap: 'click', bindinput: 'input', bindsubmit: 'submit' };
  for (const { name, value } of node.attributes) {
    if (name in events) {
      wire(element, events[name], value, instance);
    } else if (name === 'src' && tag === 'image') {
      const uri = interpolate(value, scope);
      element.src = project.assets[uri.replace(/^\//, '')] || (/^(blob:|\/media\/)/.test(uri) ? uri : '');
      element.alt = '';
      element.style.objectFit = node.getAttribute('mode') === 'aspectFit' ? 'contain' : 'cover';
    } else if (name === 'type' && tag === 'input') {
      if (value === 'digit') element.inputMode = 'decimal';
      if (value === 'number') element.inputMode = 'numeric';
    } else if (name === 'value' && (tag === 'input' || tag === 'textarea')) {
      element.value = interpolate(value, scope);
    } else if (name === 'disabled') {
      element.disabled = Boolean(bound(node, name, scope));
    } else if (name === 'aria-role') {
      element.setAttribute('role', value);
    } else if (['class', 'maxlength', 'placeholder'].includes(name) || /^(data|aria)-/.test(name)) {
      element.setAttribute(name, interpolate(value, scope));
    }
  }
  renderChildren(element, node, scope, instance);
  if (tag === 'picker') addPicker(element, node, scope, instance);
  parent.append(element);
}

function render() {
  const { path, instance } = paths.at(-1);
  const page = project.pages[path];
  title.textContent = page.config.navigationBarTitleText || project.app.window.navigationBarTitleText;
  back.hidden = paths.length < 2;
  tabs.hidden = !back.hidden;
  let template = parsed.get(path);
  if (!template) {
    const xml = page.template.replace(/&(?!amp;|lt;|gt;|quot;|apos;|#)/g, '&amp;').replace(/\bwx:else(?=\s|>)/g, 'wx:else=""');
    template = new DOMParser().parseFromString('<root xmlns:wx="urn:wx">' + xml + '</root>', 'application/xml');
    if (template.querySelector('parsererror')) throw Error('无法解析 ' + path);
    parsed.set(path, template);
  }
  const scrollTop = content.scrollTop;
  const selector = 'input, textarea, select';
  const active = document.activeElement;
  const focusIndex = [...content.querySelectorAll(selector)].indexOf(active);
  const caret = active.selectionStart;
  const fragment = document.createDocumentFragment();
  renderChildren(fragment, template.documentElement, instance.data, instance);
  content.replaceChildren(fragment);
  content.scrollTop = scrollTop;
  const next = content.querySelectorAll(selector)[focusIndex];
  if (next) {
    next.focus({ preventScroll: true });
    if (caret != null) next.setSelectionRange(caret, caret);
  }
  for (const [index, button] of [...tabs.children].entries()) {
    const tab = project.app.tabBar.list[index];
    const selected = tab.pagePath === path;
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    button.firstChild.src = project.assets[selected ? tab.selectedIconPath : tab.iconPath];
  }
}

function scheduleRender() {
  if (renderPending) return;
  renderPending = true;
  queueMicrotask(() => { renderPending = false; render(); });
}

async function start() {
  const response = await fetch('/project.json');
  if (!response.ok) throw Error(await response.text());
  project = await response.json();
  const css = document.createElement('style');
  css.textContent = project.styles + Object.values(project.pages).map((page) => page.css).join('\n');
  document.head.append(css);
  back.onclick = wx.navigateBack;
  for (const tab of project.app.tabBar.list) {
    const button = document.createElement('button');
    const image = document.createElement('img');
    image.alt = '';
    button.append(image, tab.text);
    button.onclick = () => {
      history.replaceState(null, '', '?page=' + tab.pagePath.split('/')[1]);
      openPage(tab.pagePath, {}, true);
    };
    tabs.append(button);
  }
  const requested = new URLSearchParams(location.search).get('page');
  const tab = project.app.tabBar.list.find((item) => item.pagePath.split('/')[1] === requested) || project.app.tabBar.list[0];
  openPage(tab.pagePath, {}, true);
  setInterval(async () => {
    if (document.hidden) return;
    const revision = await fetch('/revision').then((result) => result.json()).catch(() => null);
    if (revision && project.revision !== revision) location.reload();
  }, 1800);
}

start().catch((error) => { content.textContent = '预览加载失败。' + error.message; });
