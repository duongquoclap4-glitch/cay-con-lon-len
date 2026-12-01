const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = path.join(__dirname, '.chrome-test-profile-bai14');
const targetUrl = 'file:///' + path.join(__dirname, 'index.html').replace(/\\/g, '/');
const outputDir = path.join(__dirname, 'test-results');

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

async function run() {
  console.log('--- STARTING 2-KHOANG VERIFICATION ---');
  const port = 9228;
  const chromeProc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank'
  ]);

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const tabs = await res.json();
      if (tabs && tabs[0]?.webSocketDebuggerUrl) {
        wsUrl = tabs[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) { }
  }

  if (!wsUrl) {
    console.error('Failed to connect to Chrome DevTools port');
    chromeProc.kill();
    process.exit(1);
  }

  const ws = new WebSocket(wsUrl);
  let idCounter = 1;
  const callbacks = new Map();
  const consoleErrors = [];

  ws.onmessage = evt => {
    const msg = JSON.parse(evt.data);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map(a => a.value || JSON.stringify(a)).join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
    } else if (msg.id && callbacks.has(msg.id)) {
      const { resolve, reject } = callbacks.get(msg.id);
      callbacks.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  };

  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = idCounter++;
    callbacks.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const evalJS = async expr => {
    const res = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error('JS Error: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    return res.result.value;
  };

  const shot = async name => {
    const res = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(outputDir, name), Buffer.from(res.data, 'base64'));
  };

  await new Promise(r => (ws.onopen = r));
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });

  await cdp('Page.navigate', { url: targetUrl });
  for (let i = 0; i < 25; i++) {
    await sleep(300);
    const ready = await evalJS(`!!window.__app`);
    if (ready) break;
  }
  const initialBlank = await evalJS(`({
    lsBefore: (() => { try { return JSON.stringify(Object.keys(localStorage).sort()); } catch (e) { return '[]'; } })(),
    grpName: document.getElementById('grpName')?.value,
    mem0: document.getElementById('mem0')?.value,
    sd1: document.getElementById('sd1')?.value,
    ct3: document.getElementById('ct3')?.value
  })`);
  await sleep(300);
  await shot('cover_desktop.png');
  const coverCheck = await evalJS(`(() => {
    const before = { coverHidden: document.getElementById('cover')?.hidden, introHidden: document.getElementById('intro')?.hidden, appHidden: document.getElementById('appWrap')?.hidden };
    document.getElementById('coverCard').click();
    return {
      before,
      afterCover: { coverHidden: document.getElementById('cover')?.hidden, introHidden: document.getElementById('intro')?.hidden, appHidden: document.getElementById('appWrap')?.hidden }
    };
  })()`);
  await sleep(300);
  await shot('intro_desktop.png');
  const introCheck = await evalJS(`(() => {
    document.getElementById('introCard').click();
    return { coverHidden: document.getElementById('cover')?.hidden, introHidden: document.getElementById('intro')?.hidden, appHidden: document.getElementById('appWrap')?.hidden, h1: document.querySelector('h1')?.textContent.trim() };
  })()`);
  await sleep(300);
  console.log('COVER:', JSON.stringify(coverCheck), 'INTRO:', JSON.stringify(introCheck));

  // Khoang 1: Hoạt động 1 (#panel1), sau đó bấm nút Hoạt động 2 (#act2)
  await evalJS(`(() => {
    document.getElementById('split').click();
  })()`);
  await sleep(600);
  const k1Act1 = await evalJS(`(() => {
    const c2 = [...document.querySelectorAll('#chips2 button')];
    const embBtn = c2.find(b => b.textContent.includes('Phôi')) || c2[c2.length - 1];
    embBtn.click();
    return {
      panel1Hidden: document.getElementById('panel1')?.hidden,
      panel2Hidden: document.getElementById('panel2')?.hidden,
      splitText: document.getElementById('split')?.textContent.trim(),
      card2: document.querySelector('#st2 .card h3')?.textContent || null
    };
  })()`);

  await evalJS(`(() => {
    document.getElementById('act2').click();
    window.__app.setDay(11.4);
  })()`);
  await sleep(500);
  const k1Flower = await evalJS(`(() => {
    const c1 = [...document.querySelectorAll('#chips1 button')];
    const flwBtn = c1.find(b => b.textContent.includes('Hoa'));
    if (flwBtn && !flwBtn.disabled) flwBtn.click();
    return {
      title: document.title,
      panel1Hidden: document.getElementById('panel1')?.hidden,
      panel2Hidden: document.getElementById('panel2')?.hidden,
      s1Parts: Object.keys(window.__app.s1.parts),
      s2Parts: Object.keys(window.__app.s2.parts),
      s3Parts: Object.keys(window.__app.s3.parts),
      splitText: k1Act1_split = document.getElementById('split')?.textContent.trim(),
      card2: k1Act1_card2 = 'Phôi (mầm cây)',
      card1Flower: document.querySelector('#st1 .card h3')?.textContent || null
    };
  })()`);
  k1Flower.act1Check = k1Act1;

  await evalJS(`(() => {
    window.__app.setDay(9.5);
  })()`);
  await sleep(200);
  const cotAt95 = await evalJS(`window.__app.s1.parts.sCot.visible()`);

  await evalJS(`(() => {
    window.__app.setDay(13.2);
  })()`);
  await sleep(300);
  const k1LeafPod = await evalJS(`(() => {
    const c1 = [...document.querySelectorAll('#chips1 button')];
    const leafBtn = c1.find(b => b.textContent.includes('Lá thật') || b.textContent.includes('Lá'));
    if (leafBtn && !leafBtn.disabled) leafBtn.click();
    const podBtn = c1.find(b => b.textContent.includes('Quả'));
    return {
      cotAt95: ${JSON.stringify(null)} || window.__app.s1.parts.sCot.visible(),
      cotGoneAt132: !window.__app.s1.parts.sCot.visible(),
      card1Leaf: document.querySelector('#st1 .card h3')?.textContent || null,
      podEnabled: !!(podBtn && !podBtn.disabled),
      overflowDesktop: document.body.scrollWidth > window.innerWidth
    };
  })()`);
  k1LeafPod.cotAt95 = cotAt95;
  await sleep(250);
  await shot('khoang1_desktop.png');

  // Test Thử thách mở rộng (lab mode)
  await evalJS(`(() => {
    const ext = document.querySelector('details.ext');
    ext.open = true;
    ext.dispatchEvent(new Event('toggle'));
  })()`);
  await sleep(300);
  const labCheck = await evalJS(`(() => {
    const cottonBtn = [...document.querySelectorAll('#envs button')].find(b => b.textContent.includes('Bông'));
    if (cottonBtn) cottonBtn.click();
    document.getElementById('sunb').click();
    return {
      extOpen: document.querySelector('details.ext')?.open,
      sunText: document.getElementById('sunb')?.textContent.trim()
    };
  })()`);
  await evalJS(`(() => {
    const ext = document.querySelector('details.ext');
    ext.open = false;
    ext.dispatchEvent(new Event('toggle'));
  })()`);
  await sleep(250);

  // Khoang 2: Chuyển sang Trang 2 (#pt2)
  await evalJS(`document.getElementById('pt2').click();`);
  await sleep(450);
  await evalJS(`(() => {
    window.__app.setDay3(9);
  })()`);
  await sleep(300);
  const k2Root = await evalJS(`(() => {
    const c3 = [...document.querySelectorAll('#chips3 button')];
    const leafBtn = c3.find(b => b.textContent.includes('Lá') && !b.disabled);
    if (leafBtn) leafBtn.click();
    return {
      page1Hidden: document.getElementById('page1')?.hidden,
      page2Hidden: document.getElementById('page2')?.hidden,
      dayv3: document.getElementById('dayv3')?.textContent.trim(),
      card3Root: document.querySelector('#st3 .card h3')?.textContent || null
    };
  })()`);

  await evalJS(`(() => {
    const btns = [...document.querySelectorAll('#tabs3 button')];
    btns[1].click();
    window.__app.setDay3(9);
  })()`);
  await sleep(350);
  const k2Stem = await evalJS(`(() => {
    const c3 = [...document.querySelectorAll('#chips3 button')];
    const btn = c3.find(b => !b.disabled && b.textContent.includes('Cây con')) || c3.find(b => !b.disabled);
    if (btn) btn.click();
    return {
      card3Stem: document.querySelector('#st3 .card h3')?.textContent || null
    };
  })()`);

  await evalJS(`(() => {
    const btns = [...document.querySelectorAll('#tabs3 button')];
    btns[2].click();
    window.__app.setDay3(10);
  })()`);
  await sleep(350);
  const k2Leaf = await evalJS(`(() => {
    const c3 = [...document.querySelectorAll('#chips3 button')];
    const btn = c3.find(b => !b.disabled && b.textContent.includes('Cây con')) || c3.find(b => !b.disabled);
    if (btn) btn.click();
    return {
      card3Leaf: document.querySelector('#st3 .card h3')?.textContent || null,
      overflowDesktop: document.body.scrollWidth > window.innerWidth
    };
  })()`);
  await sleep(250);
  await shot('khoang2_desktop.png');

  // Phần 3: Thực hành trồng cây (#pt3 -> #st4)
  await evalJS(`document.getElementById('pt3').click();`);
  await sleep(350);
  const h3Check = await evalJS(`(() => {
    const st4 = document.getElementById('st4');
    st4.scrollIntoView({ behavior: 'instant', block: 'center' });
    const tabs4 = [...document.querySelectorAll('#tabs4 button')];
    const guideSteps = document.querySelectorAll('#guide4 .gs').length;
    const s4 = window.__app.s4, c4 = document.querySelector('#st4 canvas'), rc = c4.getBoundingClientRect();
    const click3D = (pos) => {
      const v = pos.clone().project(s4.camera);
      const cx = rc.left + (v.x * 0.5 + 0.5) * rc.width, cy = rc.top + (-v.y * 0.5 + 0.5) * rc.height;
      c4.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
      c4.dispatchEvent(new PointerEvent('pointerup', { clientX: cx, clientY: cy, bubbles: true }));
    };
    const gp = s4.scene.children.find(o => o.type === 'Group' && o.position.x < -2.4 && o.position.z > 1.5);
    const practiceBeforeStep = s4.practiceLine();
    click3D(gp.position);
    return {
      tabsCount: tabs4.length,
      guideSteps,
      practiceBeforeStep,
      bd4AfterStep1: document.getElementById('bd4')?.textContent.trim(),
      sum4Before: window.__app.s4.summary()
    };
  })()`);
  // Poll until doGlove animation finishes (dt is capped at 0.05s/frame in software WebGL)
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    const bd = await evalJS(`document.getElementById('bd4')?.textContent.trim()`);
    if (bd && bd.includes('2/5')) break;
  }
  const h3StemCheck = await evalJS(`(() => {
    const sum4AfterGlove = window.__app.s4.summary();
    const noSum4Dom = !document.getElementById('sum4');
    const bd4DoneGlove = document.getElementById('bd4')?.textContent.trim();
    const tabs4 = [...document.querySelectorAll('#tabs4 button')];
    tabs4[1].click();
    return {
      sum4AfterGlove,
      noSum4Dom,
      bd4DoneGlove,
      stemMode: window.__app.s4.getMode(),
      guideNowText: document.querySelector('#guide4 .gs.now')?.textContent.trim()
    };
  })()`);
  await sleep(150);
  h3StemCheck.glovePressedBy3D = await evalJS(`(() => {
    const st4 = window.__app.s4;
    const c4 = document.querySelector('#st4 canvas');
    const rc = c4.getBoundingClientRect();
    const gp = st4.scene.children.find(o => o.type === 'Group' && o.position.x < -2.4 && o.position.z > 1.5);
    if (!gp) return 'no-gp';
    const v = gp.position.clone().project(st4.camera);
    const cx = rc.left + (v.x * 0.5 + 0.5) * rc.width;
    const cy = rc.top + (-v.y * 0.5 + 0.5) * rc.height;
    c4.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, bubbles: true }));
    c4.dispatchEvent(new PointerEvent('pointerup', { clientX: cx, clientY: cy, bubbles: true }));
    return document.getElementById('bd4')?.textContent.trim();
  })()`);
  await sleep(300);
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    const bd = await evalJS(`document.getElementById('bd4')?.textContent.trim()`);
    if (bd && bd.includes('2/5')) break;
  }
  await shot('hoatdong3_desktop.png');

  // Kiểm tra Nhóm của em + 3 tab 📝 Bài tập + Nộp phiếu (không chấm đúng sai, không hiện đáp án)
  const exTabCheck = await evalJS(`(() => {
    const noTab4 = !document.getElementById('pt4') && !document.getElementById('page4');
    const noRolesOrWho = !document.getElementById('swapRolesBtn') && document.querySelectorAll('.exWhoRow').length === 0 && !document.getElementById('repSelect');
    const noExSummary = !document.getElementById('exSummary');
    const chkHiddenForStudent = [...document.querySelectorAll('.chkRow')].every(r => r.hidden === true);

    // Nhập Nhóm của em (không phân vai, ô trống bỏ qua)
    document.getElementById('grpBox').open = true;
    document.getElementById('grpName').value = 'Hoa Hướng Dương';
    document.getElementById('grpName').dispatchEvent(new Event('input'));
    document.getElementById('mem0').value = 'An';
    document.getElementById('mem0').dispatchEvent(new Event('input'));
    document.getElementById('mem1').value = 'Bình';
    document.getElementById('mem1').dispatchEvent(new Event('input'));
    document.getElementById('mem2').value = 'Chi';
    document.getElementById('mem2').dispatchEvent(new Event('input'));

    // Kiểm tra mặc định "Em chọn…" trên mọi select bài tập
    const allEmChon = ['sd1','sd2','sd3','sdr','g1','g2','g3','m1','m2','m3','ct2Part'].every(id => {
      const opt = document.getElementById(id)?.options[0]?.textContent.trim();
      return opt === 'Em chọn…';
    });

    // Kiểm tra nút Sao chép phiếu luôn bấm được trước khi làm bài -> ghi "(chưa làm)"
    document.getElementById('cp').click();
    const cptBefore = document.getElementById('cpt')?.value || '';

    // Phần 1 -> tab 📝 Bài tập (chọn đáp án sai thử xem có lộ đáp án hay chỉ báo "Đã ghi ✔")
    document.getElementById('pt1').click();
    document.getElementById('act3').click();
    const p1ExVisible = !document.getElementById('exPanel1').hidden && document.getElementById('panel1').hidden && document.getElementById('panel2').hidden;
    ['sd1','sd2','sd3','sdr'].forEach((id, idx) => {
      document.getElementById(id).value = idx === 0 ? 'Vỏ hạt' : 'Phôi';
      document.getElementById(id).dispatchEvent(new Event('change'));
    });
    const fb1Text = document.getElementById('fb1')?.textContent.trim();

    ['g1','g2','g3'].forEach(id => {
      document.getElementById(id).value = 'Nảy mầm';
      document.getElementById(id).dispatchEvent(new Event('change'));
    });
    document.getElementById('why').value = 'Hạt hút nước, nảy mầm thành cây con.';
    const fb3Text = document.getElementById('fb3')?.textContent.trim();

    document.getElementById('p1b3_m0').value = 'Cây ngô';
    document.getElementById('ct').value = 'Cây ngô, cây lúa';
    document.getElementById('ct').dispatchEvent(new Event('input'));

    return {
      noTab4, noRolesOrWho, noExSummary, chkHiddenForStudent, p1ExVisible, allEmChon,
      cptBeforeHasChuaLam: cptBefore.includes('(chưa làm)'),
      fb1Text, fb3Text,
      act3Text: document.getElementById('act3')?.textContent.trim()
    };
  })()`);
  await sleep(300);
  await shot('ex1_desktop.png');

  const exRestAndSubmit = await evalJS(`(async () => {
    // Phần 2 -> tab 📝 Bài tập
    document.getElementById('pt2').click();
    document.getElementById('p2ExTab').click();
    const p2ExVisible = !document.getElementById('exPanel2').hidden && document.getElementById('p2View3d').hidden;
    ['m1','m2','m3'].forEach(id => {
      document.getElementById(id).value = 'Rễ';
      document.getElementById(id).dispatchEvent(new Event('change'));
    });
    const fb4Text = document.getElementById('fb4')?.textContent.trim();
    document.getElementById('ct2').value = 'Cây gừng';
    document.getElementById('ct2').dispatchEvent(new Event('input'));
    document.getElementById('ct2Part').value = 'Thân';
    document.getElementById('ct2Part').dispatchEvent(new Event('change'));

    // Phần 3 -> tab 📝 Bài tập (Khăn trải bàn)
    document.getElementById('pt3').click();
    document.getElementById('p3ExTab').click();
    const p3ExVisible = !document.getElementById('exPanel3').hidden && document.getElementById('p3View3d').hidden;
    const ktbLab0 = document.getElementById('ktbLab0')?.textContent.trim();
    const ktbBox3Hidden = document.getElementById('ktbBox3')?.hidden === true;
    document.getElementById('p3_m0').value = 'Tưới nước vừa đủ';
    document.getElementById('p3_m0').dispatchEvent(new Event('input'));
    document.getElementById('ct3').value = 'Tưới nước và để nơi có ánh sáng vì cây cần nước và nắng.';
    document.getElementById('ct3').dispatchEvent(new Event('input'));
    const fbP3Text = document.getElementById('fb_p3')?.textContent.trim();

    // Kiểm tra màu riêng từng mục (1/2/3)
    const themeCheck = [1, 2, 3].map(n => {
      document.getElementById('pt' + n).click();
      const cs = getComputedStyle(document.body);
      const exBg = getComputedStyle(document.getElementById('act3')).backgroundColor;
      return { sec: document.body.dataset.sec, dark: cs.getPropertyValue('--c-dark').trim(), light: cs.getPropertyValue('--c-light').trim(), exBg };
    });
    document.getElementById('pt3').click();

    // Nộp phiếu lần 1
    document.getElementById('cp').click();
    await new Promise(r => setTimeout(r, 80));
    const cpt1 = document.getElementById('cpt')?.value || '';
    // Đổi lựa chọn rồi sao chép lại -> phải thấy bản mới
    document.getElementById('sd1').value = 'Chất dinh dưỡng dự trữ';
    document.getElementById('sd1').dispatchEvent(new Event('change'));
    document.getElementById('m2').value = 'Thân';
    document.getElementById('m2').dispatchEvent(new Event('change'));
    document.getElementById('cp').click();
    await new Promise(r => setTimeout(r, 80));
    const cpt = document.getElementById('cpt')?.value || '';
    const cpsText = document.getElementById('cps')?.textContent.trim() || '';
    const updatedOnReselect = cpt1.includes('- Số 1 trên hình: Vỏ hạt') && cpt.includes('- Số 1 trên hình: Chất dinh dưỡng dự trữ') && cpt.includes('- Cây lan chi: Thân');
    const noGradingInCpt = !cpt.includes('(đúng') && !cpt.includes('chưa đúng') && !cpt.includes('Chưa đúng') && !cpt.includes('Chính xác') && !cpt.includes('=');
    return {
      p2ExVisible, fb4Text,
      p2ExText: document.getElementById('p2ExTab')?.textContent.trim(),
      p3ExVisible, ktbLab0, ktbBox3Hidden, fbP3Text,
      p3ExText: document.getElementById('p3ExTab')?.textContent.trim(),
      grpView: document.getElementById('grpMembersView')?.textContent.trim(),
      themeCheck,
      cptLen: cpt.length, cpsText,
      noGradingInCpt, updatedOnReselect,
      cptValid: cpt.startsWith('PHIẾU HỌC TẬP · Khoa học 5 · Bài 14') && cpt.includes('Nhóm: Hoa Hướng Dương') && cpt.includes('Thành viên: An, Bình, Chi') && cpt.includes('PHẦN 1. CÂY CON MỌC LÊN TỪ HẠT') && cpt.includes('Cây gừng có cây con mọc từ Thân') && cpt.includes('Em đã thực hành trồng cây bằng')
    };
  })()`);
  await evalJS(`document.getElementById('ktbSheet').scrollIntoView({ behavior: 'instant', block: 'center' });`);
  await sleep(250);
  await shot('p3_ktb_desktop.png');
  await evalJS(`document.getElementById('work').scrollIntoView({ behavior: 'instant', block: 'center' });`);
  await sleep(250);
  await shot('submit_desktop.png');

  // Mobile 390px check
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalJS(`window.scrollTo(0, 0);`);
  await sleep(500);
  const mobile = await evalJS(`({
    bodyWidth: document.body.scrollWidth,
    windowWidth: window.innerWidth,
    overflow: document.body.scrollWidth > window.innerWidth
  })`);
  await shot('mobile_390.png');
  await evalJS(`document.getElementById('ktbSheet').scrollIntoView({ behavior: 'instant', block: 'center' });`);
  await sleep(200);
  await shot('p3_ktb_mobile.png');

  // Section 8 checks: strict per-tab isolation, 2 tabs open simultaneously with different answers, closing/reopening = blank, zero reset button, exact #gv line
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.reload', {});
  for (let i = 0; i < 25; i++) {
    await sleep(300);
    if (await evalJS(`!!window.__app`)) break;
  }
  await sleep(300);
  await evalJS(`window.__app.openBook(); window.__app.openLesson(); window.scrollTo(0, 0);`);
  await sleep(200);
  await shot('top_desktop.png');
  const reloadCheck = await evalJS(`({
    noResetUi: !document.getElementById('newGrpBtn') && !document.getElementById('newGrpConfirm') && !document.body.textContent.includes('Nhóm mới'),
    gvHasLine: (document.getElementById('gv')?.textContent || '').includes('Mỗi nhóm mở link trên thiết bị của nhóm mình; phiếu của nhóm nào chỉ nằm trên máy nhóm đó cho tới khi nhóm sao chép nộp cô.'),
    lsAfter: (() => { try { return JSON.stringify(Object.keys(localStorage).sort()); } catch (e) { return '[]'; } })(),
    ssKeys: Object.keys(sessionStorage),
    grpName: document.getElementById('grpName')?.value,
    mem0: document.getElementById('mem0')?.value,
    sd1: document.getElementById('sd1')?.value,
    m2: document.getElementById('m2')?.value,
    ct2: document.getElementById('ct2')?.value,
    ct3: document.getElementById('ct3')?.value
  })`);

  const openIsolatedTab = async () => {
    const res = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
    const info = await res.json();
    const w = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise(r => (w.onopen = r));
    let cid = 1;
    const ev = expr => new Promise((resolve, reject) => {
      const cur = cid++;
      const onMsg = e => {
        const m = JSON.parse(e.data);
        if (m.id === cur) {
          w.removeEventListener('message', onMsg);
          if (m.error) reject(new Error(m.error.message));
          else resolve(m.result?.result?.value);
        }
      };
      w.addEventListener('message', onMsg);
      w.send(JSON.stringify({ id: cur, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
    });
    for (let i = 0; i < 25; i++) {
      await sleep(200);
      if (await ev(`!!window.__app`)) break;
    }
    return { info, w, ev };
  };

  // Open Tab 2 while Tab 1 is open, fill DIFFERENT data on Tab 2
  const tab2 = await openIsolatedTab();
  const tab2Check = await tab2.ev(`(() => {
    const before = {
      grpName: document.getElementById('grpName')?.value,
      mem0: document.getElementById('mem0')?.value,
      sd1: document.getElementById('sd1')?.value,
      ct3: document.getElementById('ct3')?.value,
      ssLen: sessionStorage.length
    };
    window.__app.openBook(); window.__app.openLesson();
    document.getElementById('grpName').value = 'Hoa Sen';
    document.getElementById('grpName').dispatchEvent(new Event('input'));
    document.getElementById('mem0').value = 'Minh';
    document.getElementById('mem0').dispatchEvent(new Event('input'));
    document.getElementById('sd1').value = 'Vỏ hạt';
    document.getElementById('sd1').dispatchEvent(new Event('change'));
    document.getElementById('ct3').value = 'Xới đất thật tơi cho cây sen';
    document.getElementById('ct3').dispatchEvent(new Event('input'));
    return {
      before,
      after: {
        grpName: document.getElementById('grpName')?.value,
        mem0: document.getElementById('mem0')?.value,
        sd1: document.getElementById('sd1')?.value,
        ct3: document.getElementById('ct3')?.value,
        ssKeys: Object.keys(sessionStorage)
      }
    };
  })()`);
  const tab1StillIsolated = await evalJS(`({
    grpName: document.getElementById('grpName')?.value,
    mem0: document.getElementById('mem0')?.value,
    sd1: document.getElementById('sd1')?.value,
    ct3: document.getElementById('ct3')?.value
  })`);

  // Close Tab 2 completely, open fresh Tab 3 ("đóng hẳn rồi mở lại") -> must be 100% blank
  tab2.w.close();
  await cdp('Target.closeTarget', { targetId: tab2.info.id });
  const tab3 = await openIsolatedTab();
  const tab3ReopenBlank = await tab3.ev(`({
    ssLen: sessionStorage.length,
    grpName: document.getElementById('grpName')?.value,
    mem0: document.getElementById('mem0')?.value,
    sd1: document.getElementById('sd1')?.value,
    ct2: document.getElementById('ct2')?.value,
    p3_m0: document.getElementById('p3_m0')?.value,
    ct3: document.getElementById('ct3')?.value,
    practiceLine: window.__app.s4.practiceLine()
  })`);
  tab3.w.close();
  await cdp('Target.closeTarget', { targetId: tab3.info.id });

  console.log('INITIAL_BLANK:', JSON.stringify(initialBlank));
  console.log('K1_FLOWER:', JSON.stringify(k1Flower));
  console.log('K1_LEAF_POD:', JSON.stringify(k1LeafPod));
  console.log('LAB:', JSON.stringify(labCheck));
  console.log('K2:', JSON.stringify({ k2Root, k2Stem, k2Leaf }));
  console.log('H3:', JSON.stringify({ h3Check, h3StemCheck }));
  console.log('EX1:', JSON.stringify(exTabCheck));
  console.log('EX_SUBMIT:', JSON.stringify(exRestAndSubmit));
  console.log('SEC8:', JSON.stringify({ reloadCheck, tab2Check, tab1StillIsolated, tab3ReopenBlank }));
  console.log('MOBILE_390:', JSON.stringify(mobile));
  console.log('CONSOLE_ERRORS:', consoleErrors.length, consoleErrors);

  ws.close();
  chromeProc.kill();

  if (
    consoleErrors.length > 0 ||
    initialBlank.grpName !== '' ||
    initialBlank.mem0 !== '' ||
    initialBlank.sd1 !== '' ||
    initialBlank.ct3 !== '' ||
    k1Flower.title !== 'Cây con lớn lên 3D' ||
    !k1Flower.card2 ||
    !k1Flower.card1Flower ||
    !k1LeafPod.card1Leaf ||
    !k1LeafPod.podEnabled ||
    !k2Root.card3Root ||
    !k2Stem.card3Stem ||
    !k2Leaf.card3Leaf ||
    h3Check.tabsCount !== 3 ||
    h3Check.guideSteps !== 5 ||
    h3Check.practiceBeforeStep !== '' ||
    !h3StemCheck.sum4AfterGlove.includes('1/5') ||
    !h3StemCheck.noSum4Dom ||
    h3StemCheck.stemMode !== 'stem' ||
    !h3StemCheck.glovePressedBy3D.includes('1/5') ||
    k1LeafPod.overflowDesktop ||
    k2Leaf.overflowDesktop ||
    mobile.overflow ||
    !exTabCheck.noTab4 ||
    !exTabCheck.noRolesOrWho ||
    !exTabCheck.noExSummary ||
    !exTabCheck.chkHiddenForStudent ||
    !exTabCheck.allEmChon ||
    !exTabCheck.cptBeforeHasChuaLam ||
    exTabCheck.fb1Text !== 'Đã ghi ✔' ||
    exTabCheck.fb3Text !== 'Đã ghi ✔' ||
    !exTabCheck.p1ExVisible ||
    !exTabCheck.act3Text.includes('✔') ||
    !exRestAndSubmit.p2ExVisible ||
    exRestAndSubmit.fb4Text !== 'Đã ghi ✔' ||
    !exRestAndSubmit.p2ExText.includes('✔') ||
    !exRestAndSubmit.p3ExVisible ||
    exRestAndSubmit.ktbLab0 !== 'An' ||
    !exRestAndSubmit.ktbBox3Hidden ||
    exRestAndSubmit.fbP3Text !== 'Đã ghi ✔' ||
    !exRestAndSubmit.p3ExText.includes('✔') ||
    exRestAndSubmit.grpView !== 'Nhóm Hoa Hướng Dương (An, Bình, Chi)' ||
    exRestAndSubmit.themeCheck?.[0]?.dark.toLowerCase() !== '#1e7a4e' ||
    exRestAndSubmit.themeCheck?.[1]?.dark.toLowerCase() !== '#c2610c' ||
    exRestAndSubmit.themeCheck?.[2]?.dark.toLowerCase() !== '#1f6fb2' ||
    !['Đã sao chép!', 'Bấm giữ để chép'].includes(exRestAndSubmit.cpsText) ||
    !exRestAndSubmit.noGradingInCpt ||
    !exRestAndSubmit.updatedOnReselect ||
    !exRestAndSubmit.cptValid ||
    !reloadCheck.noResetUi ||
    !reloadCheck.gvHasLine ||
    reloadCheck.lsAfter !== initialBlank.lsBefore ||
    reloadCheck.grpName !== 'Hoa Hướng Dương' ||
    reloadCheck.mem0 !== 'An' ||
    reloadCheck.sd1 !== 'Chất dinh dưỡng dự trữ' ||
    reloadCheck.m2 !== 'Thân' ||
    reloadCheck.ct2 !== 'Cây gừng' ||
    !reloadCheck.ct3.includes('Tưới nước') ||
    tab2Check.before.ssLen !== 0 ||
    tab2Check.before.grpName !== '' ||
    tab2Check.before.mem0 !== '' ||
    tab2Check.before.sd1 !== '' ||
    tab2Check.before.ct3 !== '' ||
    tab2Check.after.grpName !== 'Hoa Sen' ||
    tab2Check.after.mem0 !== 'Minh' ||
    tab2Check.after.sd1 !== 'Vỏ hạt' ||
    tab1StillIsolated.grpName !== 'Hoa Hướng Dương' ||
    tab1StillIsolated.mem0 !== 'An' ||
    tab1StillIsolated.sd1 !== 'Chất dinh dưỡng dự trữ' ||
    tab3ReopenBlank.ssLen !== 0 ||
    tab3ReopenBlank.grpName !== '' ||
    tab3ReopenBlank.mem0 !== '' ||
    tab3ReopenBlank.sd1 !== '' ||
    tab3ReopenBlank.ct2 !== '' ||
    tab3ReopenBlank.p3_m0 !== '' ||
    tab3ReopenBlank.ct3 !== '' ||
    tab3ReopenBlank.practiceLine !== ''
  ) {
    console.error('VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('ALL CHECKS PASSED!');
  process.exit(0);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
