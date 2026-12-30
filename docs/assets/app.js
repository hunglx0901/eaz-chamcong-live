
  /* ===== Kênh lấy động từ sheet Kenh; màu gán ổn định theo tên ===== */
  var PALETTE = ['#e85fae','#9b6ef0','#45bce6','#f6a93b','#3bd1a6','#f48fb1','#5b8def','#e0913a'];
  function channelColor(name){
    var h = 0, s = String(name);
    for(var i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) >>> 0; }
    return PALETTE[h % PALETTE.length];
  }

  var state = { records: [], staff: [], staffFull: [], channels: [], salary: {}, editingId: null, requests: [] };
  function $(id){ return document.getElementById(id); }

  /* ==================== INJECT CSS cho UI mapping tên (preview import) ====================
   * Style này thuộc feature "cảnh báo tên gần giống khi import" — thêm tự động khi load.
   * Có thể cắt và dán vào CSS.html để gọn nếu muốn, nhưng để đây cũng OK.
   */
  (function injectImportMappingCSS(){
    var css = ''
      + '.import-warn { background:#fff3d6; border-left:4px solid #f5a623; padding:12px 14px; border-radius:10px; margin-top:14px; color:#7a5100; font-size:13.5px; }'
      + '.import-mapping { background:#fff; border:1.5px solid var(--line); border-radius:12px; padding:12px 14px; margin-top:10px; }'
      + '.import-mapping-head { font-size:14px; margin-bottom:10px; color:var(--text); }'
      + '.import-mapping-body { display:flex; flex-direction:column; gap:4px; }'
      + '.import-radio { display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:8px; cursor:pointer; font-size:13.5px; flex-wrap:wrap; }'
      + '.import-radio:hover { background:var(--field); }'
      + '.import-radio input[type="radio"] { width:16px; height:16px; accent-color:var(--accent); cursor:pointer; flex-shrink:0; margin:0; }'
      + '.import-radio > span { line-height:1.4; }'
      + '.score-badge { font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:999px; margin-left:auto; white-space:nowrap; }'
      + '.score-exact, .score-high { background:#d6f4ee; color:#0c8c79; }'
      + '.score-med { background:#fff3d6; color:#9a6a00; }'
      + '.score-low { background:var(--field); color:var(--text-faint); }'
      + '.cfg-name { display:flex; flex-direction:column; gap:2px; min-width:0; }'
      + '.cfg-nameline { font-weight:600; }'
      + '.cfg-subline { font-size:11.5px; color:var(--text-faint); font-weight:400; line-height:1.3; overflow:hidden; text-overflow:ellipsis; }'
      + '.staff-row-merge { background:transparent; border:none; cursor:pointer; padding:4px 8px; border-radius:7px; color:var(--text-faint); font-size:13px; margin-left:auto; }'
      + '.staff-row-merge:hover { color:var(--accent); background:var(--field); }'
      + '.staff-row-code { flex:0 0 auto; width:130px; padding:5px 10px; border:1px solid transparent; border-radius:6px; background:transparent; font-size:11.5px; color:var(--text-faint); text-align:center; font-family:inherit; transition:all .15s; margin-left:auto; }'
      + '.staff-row-code:hover { border-color:var(--line); color:var(--text); }'
      + '.staff-row-code:focus { outline:none; border-color:var(--accent); background:var(--field); color:var(--text); }'
      + '.staff-row-code:not([value=""]):not(:placeholder-shown) { color:var(--text); font-weight:600; background:var(--field); }'
      + '.staff-row-code + .staff-row-merge { margin-left:0; }';
    var s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  })();

  /* ===================== ĐĂNG NHẬP & PHÂN QUYỀN ===================== */
  var AUTH = { token:null, role:null, channel:'', channels:[], staff:'', username:'' };
  var PERM = { tabs:[], canAdd:false, canEdit:false, canDel:false, salaryEditable:false, manageUsers:false, usersLimited:false, manageReadonly:false, showForm:false, lockName:false, lockChannel:false };
  var usersCache = [];
  var editingUser = null;

  function computePerm(role){
    if(role==='owner') return { tabs:['dashboard','overview','alerts','payroll','manage','users'], canAdd:false, canEdit:true, canDel:true, salaryEditable:true, manageUsers:true, usersLimited:false, manageReadonly:false, showForm:false, checkInFlow:false, lockName:false, lockChannel:false };
    if(role==='admin') return { tabs:['dashboard','overview','alerts','payroll','manage'], canAdd:false, canEdit:false, canDel:false, salaryEditable:false, manageUsers:false, usersLimited:false, manageReadonly:true, showForm:false, checkInFlow:false, lockName:false, lockChannel:false };
    if(role==='lead')  return { tabs:['dashboard','overview','alerts','payroll','users'], canAdd:false, canEdit:true, canDel:true, salaryEditable:true, manageUsers:true, usersLimited:true, manageReadonly:false, showForm:false, checkInFlow:false, lockName:false, lockChannel:false };
    if(role==='staff') return { tabs:['dashboard','overview','payroll'], canAdd:false, canEdit:false, canDel:false, salaryEditable:false, manageUsers:false, usersLimited:false, manageReadonly:false, showForm:false, checkInFlow:true, lockName:true, lockChannel:true };
    return { tabs:[], canAdd:false, canEdit:false, canDel:false, salaryEditable:false, manageUsers:false, usersLimited:false, manageReadonly:false, showForm:false, checkInFlow:false, lockName:false, lockChannel:false };
  }
  function roleLabel(r){ return {owner:'Owner', admin:'Admin', lead:'Lead kênh', staff:'Nhân viên'}[r] || r; }
  function roleCls(r){ return {owner:'r-owner', admin:'r-admin', lead:'r-lead', staff:'r-staff'}[r] || ''; }

  // Nếu token hết hạn/không hợp lệ -> ép đăng nhập lại. Trả true nếu đã chặn.
  function authGate(res){ if(res && res.code==='AUTH'){ doLogout(true); return true; } return false; }

  function applyAuth(res){
    if(res.token) AUTH.token = res.token;
    AUTH.role = res.role; AUTH.channel = res.channel || ''; AUTH.staff = res.staff || ''; AUTH.username = res.username || '';
    AUTH.channels = res.channels || (res.channel ? [res.channel] : []);
    AUTH.firstLogin = !!res.firstLogin;
    AUTH.managed = res.managed || [];
    PERM = computePerm(AUTH.role);
    if(AUTH.role === 'lead' && AUTH.staff) PERM.checkInFlow = true; // Lead có gắn nhân sự thì tự check-in được
    try { if(res.token) localStorage.setItem('eaz_token', res.token); } catch(e){}
  }
  function showLogin(msg){
    $('authScreen').style.display = 'flex';
    $('wrap').style.display = 'none';
    $('authMsg').textContent = msg || '';
  }
  function doLogin(){
    var u = $('lg_user').value.trim(), p = $('lg_pass').value;
    if(!u || !p){ $('authMsg').textContent = 'Nhập tài khoản và mật khẩu.'; return; }
    $('lg_btn').disabled = true; $('authMsg').textContent = 'Đang đăng nhập…';
    google.script.run
      .withSuccessHandler(function(res){
        $('lg_btn').disabled = false;
        if(!res || !res.success){ $('authMsg').textContent = (res && res.error) || 'Đăng nhập thất bại.'; return; }
        applyAuth(res); $('lg_pass').value = ''; $('authMsg').textContent = ''; startApp();
      })
      .withFailureHandler(function(e){ $('lg_btn').disabled = false; $('authMsg').textContent = 'Lỗi kết nối: ' + (e && e.message ? e.message : e); })
      .login(u, p);
  }
  function doLogout(expired){
    try { localStorage.removeItem('eaz_token'); } catch(e){}
    AUTH = { token:null, role:null, channel:'', staff:'', username:'' }; state.ownShifts = []; state.clockChannels = null;
    TK = { data:{}, months:{}, local:null, loading:false, up:'', apiErr:'' }; ALS = newALS_(); FX = newFX_();
    showLogin(expired ? 'Phiên đã hết hạn, đăng nhập lại nhé.' : '');
  }
  function changeMyPasswordUI(){
    var oldPw = prompt('Mật khẩu hiện tại:'); if(oldPw===null) return;
    var newPw = prompt('Mật khẩu mới (tối thiểu 4 ký tự):'); if(newPw===null) return;
    google.script.run.withSuccessHandler(function(res){
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Đổi mật khẩu thất bại.', true); return; }
      toast('Đã đổi mật khẩu.');
    }).withFailureHandler(onFailure).changeMyPassword(AUTH.token, oldPw, newPw);
  }

  function startApp(){
    $('authScreen').style.display = 'none';
    $('wrap').style.display = '';
    applyRoleUI();
    // TỐI ƯU: các lượt gọi backend độc lập chạy SONG SONG (không đợi nhau) — giảm thời gian tải ban đầu.
    // loadRequests() vốn đã được gọi lại (refresh) bên trong loadShifts() mỗi khi ca live thay đổi — giữ nguyên,
    // chỉ thêm 1 lượt gọi song song ở đây để "Yêu cầu chờ duyệt" hiện sớm hơn, không phải chờ getShifts xong trước.
    loadChannels(); loadStaff(); loadShifts(); loadRequests();
    if(PERM.manageUsers) loadUsers();
    if(AUTH.role === 'owner'){
      renderFixedStaffList();
      google.script.run.withSuccessHandler(function(res){
        if(res && res.success && res.url){ $('dbLink').innerHTML = ' · <a href="'+res.url+'" target="_blank">Mở Google Sheets database</a>'; }
      }).withFailureHandler(function(){}).getDatabaseUrl(AUTH.token);
    }
  }

  function applyRoleUI(){
    $('userBox').style.display = '';
    $('userName').textContent = AUTH.username;
    var extra = (AUTH.role==='lead' && AUTH.channels.length) ? (' · ' + AUTH.channels.join(', ') + (AUTH.staff ? ' · ' + AUTH.staff : ''))
              : (AUTH.role==='staff' && AUTH.staff) ? (' · ' + AUTH.staff) : '';
    $('userRole').textContent = roleLabel(AUTH.role) + extra;
    var first = null;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function(btn){
      var t = btn.getAttribute('data-tab');
      var ok = PERM.tabs.indexOf(t) >= 0;
      btn.style.display = ok ? '' : 'none';
      if(ok && !first) first = t;
    });
    // Quản lý: Admin chỉ xem -> ẩn các ô thêm/xoá (qua CSS .manage-readonly)
    document.body.classList.toggle('manage-readonly', PERM.manageReadonly);
    // Tài khoản: Lead xem được danh sách nhân viên của mình (để sửa kênh)
    if($('usersListCard')) $('usersListCard').style.display = '';
    // Import lịch sử: chỉ Owner
    if($('importCard')) $('importCard').style.display = (AUTH.role==='owner') ? '' : 'none';
    if(PERM.tabs.indexOf('overview') >= 0 && AUTH.role !== 'staff') first = 'overview';
    showTab(first);
    // Form chấm công
    $('colForm').style.display = (PERM.showForm || PERM.checkInFlow) ? '' : 'none';
    $('grid-dashboard').classList.toggle('noform', !(PERM.showForm || PERM.checkInFlow));
    $('manualFormCard').style.display = PERM.showForm ? '' : 'none';
    $('checkCard').style.display = PERM.checkInFlow ? '' : 'none';
    if(PERM.checkInFlow) renderCheckCard();
    if(PERM.lockName){
      $('nameSelectWrap').style.display = 'none';
      $('f_nameLockedWrap').style.display = '';
      $('f_nameLocked').textContent = AUTH.staff;
    } else {
      $('nameSelectWrap').style.display = '';
      $('f_nameLockedWrap').style.display = 'none';
    }
  }
  function showTab(t){
    if(!t) return;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function(b){ b.classList.toggle('active', b.getAttribute('data-tab')===t); });
    ['dashboard','overview','alerts','payroll','manage','users'].forEach(function(name){
      var el = $('tab-'+name); if(el) el.style.display = (name===t) ? '' : 'none';
    });
    if(t==='overview') renderOverviewIfStale_();
    if(t==='alerts') renderAlerts();
    if(t==='payroll') loadPayroll();
    if(t==='users'){ if(PERM.usersLimited && usersCache.length === 0){ loadUsers(); } else { renderUsers(); } }
  }


  /* ----------------- Tiện ích ----------------- */
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function fmtVND(n){ return (Number(n)||0).toLocaleString('vi-VN'); }
  function parseVND(s){ return Number(String(s).replace(/[^\d]/g,'')) || 0; }
  function fmtDate(iso){
    if(!iso) return '';
    var p = String(iso).split('-');
    if(p.length===3 && p[0].length===4) return p[2].slice(0,2)+'/'+p[1];
    var d = new Date(iso);
    if(!isNaN(d.getTime())){
      return ('0'+d.getDate()).slice(-2)+'/'+('0'+(d.getMonth()+1)).slice(-2);
    }
    return String(iso);
  }
  // Loại ngày tự suy ra: Mega = ngày==tháng (1/1,2/2..12/12); Mini = ngày 1,15,25
  function dayType(iso){
    if(!iso) return null;
    var mo, dy, p = String(iso).split('-');
    if(p.length===3 && p[0].length===4){ mo = parseInt(p[1],10); dy = parseInt(p[2],10); }
    else { var d = new Date(iso); if(isNaN(d.getTime())) return null; mo = d.getMonth()+1; dy = d.getDate(); }
    if(!mo || !dy) return null;
    if(dy === mo) return { key:'mega', label:'Mega Sale', short:'Mega' };
    if(dy===1 || dy===15 || dy===25) return { key:'mini', label:'Mini Sale', short:'Mini' };
    return { key:'normal', label:'Ngày thường', short:'' };
  }
  function fmtHours(h){ return (Number(h)||0).toFixed(1); }

  function calcHours(start, end){
    if(!start || !end) return 0;
    var a = start.split(':').map(Number), b = end.split(':').map(Number);
    var diff = (b[0]*60+b[1]) - (a[0]*60+a[1]);
    if(diff < 0) diff += 1440; // giờ ra = giờ vào => 0 giờ, giống cách tính lương
    return diff/60;
  }
  function fmtDur(h){
    var min = Math.round(h*60);
    return Math.floor(min/60) + 'h ' + String(min%60).padStart(2,'0') + 'm';
  }

  /* Ép giá trị start/end về "HH:mm" — chống trường hợp Google Sheets trả về Date object
   * (VD "Sat Dec 30 1899 12:00:00 GMT+0700...") khi ô bị đổi format thành Time/Date.
   * Sau khi normalize, hiển thị + toMin + calcHours đều làm việc bình thường.
   * Sửa 1 ca (bấm ✎) rồi Lưu sẽ ghi đè cell về text đúng, tự khắc phục dữ liệu gốc.
   */
  function normalizeShiftTime(v){
    if(v == null || v === '') return '';
    var s = String(v).trim();
    if(!s) return '';
    // Đã đúng định dạng HH:mm hoặc HH:mm:ss
    var m = s.match(/^(\d{1,2}):(\d{2})(:\d{2})?$/);
    if(m) return ('0'+m[1]).slice(-2) + ':' + m[2];
    // Trích HH:mm bất kỳ trong chuỗi (áp dụng cho Date.toString(), ISO, ...)
    var m2 = s.match(/(\d{1,2}):(\d{2})/);
    if(m2) return ('0'+m2[1]).slice(-2) + ':' + m2[2];
    return '';
  }

  function toast(msg, isErr){
    var el = document.createElement('div');
    el.className = 'toast' + (isErr ? ' err' : '');
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(function(){ el.style.opacity='0'; el.style.transition='opacity .3s'; setTimeout(function(){ el.remove(); }, 300); }, isErr ? 5000 : 3000);
  }
  function overlay(on){ $('overlay').classList.toggle('show', !!on); }

  var _confirmCb = null;
  function confirmDialog(msg, onOk, opts){
    opts = opts || {};
    $('confirmTitle').textContent = opts.title || 'Xác nhận';
    if(opts.html){ $('confirmMsg').innerHTML = msg; }
    else { $('confirmMsg').textContent = msg; }
    $('confirmOk').textContent = opts.okText || 'Xác nhận';
    $('confirmOk').classList.toggle('btn-danger', !!opts.danger);
    _confirmCb = onOk;
    $('confirmModal').style.display = 'flex';
  }
  function closeConfirm(){ $('confirmModal').style.display = 'none'; _confirmCb = null; }

  /* Bộ xử lý lỗi chung cho mọi google.script.run (không nuốt lỗi) */
  function onFailure(err){
    overlay(false);
    setBtnLoading(false);
    toast('Lỗi kết nối máy chủ: ' + (err && err.message ? err.message : err), true);
    console.error(err);
  }

  /* ----------------- Kênh ----------------- */
  function loadChannels(){
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Không tải được kênh.', true); return; }
        state.channels = res.data || [];
        state.clockChannels = (res.clock && res.clock.length) ? res.clock : state.channels;
        if(PERM.checkInFlow) renderCheckCard();
        renderChannelList();
        renderChannelOptions();
        renderAll();
        if(PERM.manageUsers) refreshUserFormOptions();
        maybeShowChannelSetup();
      })
      .withFailureHandler(onFailure)
      .getChannels(AUTH.token);
  }

  function renderChannelOptions(){
    var optsForm = '<option value="">— Chọn kênh —</option>' +
      state.channels.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join('');
    var curForm = $('f_channel').value;
    $('f_channel').innerHTML = optsForm;
    if(state.channels.indexOf(curForm) >= 0) $('f_channel').value = curForm;
    if($('ci_channel')){
      var curCi = $('ci_channel').value;
      $('ci_channel').innerHTML = optsForm;
      if(state.channels.indexOf(curCi) >= 0) $('ci_channel').value = curCi;
    }

    var curFil = $('filterChannel').value;
    $('filterChannel').innerHTML = '<option value="">Tất cả kênh</option>' +
      state.channels.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join('');
    if(state.channels.indexOf(curFil) >= 0) $('filterChannel').value = curFil;
  }

  function applyChanSearch_(){
    var q = ($('channelSearch')&&$('channelSearch').value||'').trim().toLowerCase();
    Array.prototype.forEach.call(document.querySelectorAll('#channelList .staff-chip'), function(c){
      c.style.display = (!q || c.textContent.toLowerCase().indexOf(q)>=0) ? '' : 'none'; });
  }
  document.addEventListener('input', function(e){
    if(e.target && e.target.id==='channelSearch') applyChanSearch_();
  });
  function renderChannelList(){
    var el = $('channelList');
    if($('channelCount')) $('channelCount').textContent = state.channels.length ? state.channels.length : '';
    if(!state.channels.length){ el.innerHTML = '<span class="staff-empty">Chưa có kênh nào.</span>'; return; }
    el.innerHTML = state.channels.map(function(n){
      return '<span class="staff-chip"><span class="dot" style="background:'+channelColor(n)+';margin-right:2px"></span>'+esc(n)+'<button data-chan="'+esc(n)+'" title="Xoá">✕</button></span>';
    }).join('');
    applyChanSearch_();
    Array.prototype.forEach.call(el.querySelectorAll('[data-chan]'), function(b){
      b.onclick = function(){ removeChannel(b.getAttribute('data-chan')); };
    });
  }

  function addChannelUI(){
    var name = $('c_name').value.trim();
    if(!name){ toast('Nhập tên kênh cần thêm.', true); return; }
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Thêm kênh thất bại.', true); return; }
        toast('Đã thêm kênh.');
        $('c_name').value = '';
        loadChannels();
      })
      .withFailureHandler(onFailure)
      .addChannel(AUTH.token, name);
  }

  function removeChannel(name){
    confirmDialog('Xoá kênh "'+name+'" khỏi danh sách?\n(Các ca đã ghi nhận vẫn được giữ nguyên.)', function(){
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Xoá kênh thất bại.', true); return; }
        toast('Đã xoá kênh.');
        loadChannels();
      })
      .withFailureHandler(onFailure)
      .deleteChannel(AUTH.token, name);
    }, {danger:true, okText:'Xoá'});
  }

  /* ----------------- Nhân sự ----------------- */
  function loadStaff(){
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Không tải được nhân sự.', true); return; }
        state.staff = res.data || [];
        state.staffFull = res.full || state.staff.map(function(n){ return {name:n, code:''}; });
        renderStaffList();
        if($('tab-payroll') && $('tab-payroll').style.display!=='none' && typeof renderCfgKenh==='function') renderCfgKenh();
        renderNameOptions();
        if(PERM.manageUsers) refreshUserFormOptions();
      })
      .withFailureHandler(onFailure)
      .getStaff(AUTH.token);
  }

  function addStaffUI(){
    var name = $('s_name').value.trim();
    var code = $('s_code') ? $('s_code').value.trim() : '';
    if(!name){ toast('Nhập tên nhân sự cần thêm.', true); return; }
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Thêm thất bại.', true); return; }
        toast('Đã thêm nhân sự "'+((res && res.name) || name)+'".');
        $('s_name').value = '';
        if($('s_code')) $('s_code').value = '';
        loadStaff();
      })
      .withFailureHandler(onFailure)
      .addStaff(AUTH.token, name, code);
  }

  function removeStaff(name){
    confirmDialog('Xoá nhân sự "'+name+'" khỏi danh sách?\n(Các ca live đã ghi nhận vẫn được giữ nguyên.)', function(){
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Xoá thất bại.', true); return; }
        toast('Đã xoá nhân sự.');
        loadStaff();
      })
      .withFailureHandler(onFailure)
      .deleteStaff(AUTH.token, name);
    }, {danger:true, okText:'Xoá'});
  }

  /* ----------------- Đọc dữ liệu ----------------- */
  function loadShifts(){
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Không tải được dữ liệu.', true); return; }
        // FIX: Chuẩn hoá start/end về "HH:mm" cho mọi ca (chống Date object từ sheet).
        // Với ca đã đóng mà hours = 0 do dữ liệu cũ sai, tính lại từ start/end đã chuẩn.
        var recs = (res.data || []).map(function(r){
          r.start = normalizeShiftTime(r.start);
          r.end = normalizeShiftTime(r.end);
          if(!r.open && r.start && r.end && (!r.hours || r.hours === 0)){
            r.hours = calcHours(r.start, r.end);
          }
          return r;
        });
        // Lead: ca của chính mình ở kênh không quản lý để riêng, không lẫn vào số liệu và cảnh báo của kênh
        state.records = recs.filter(function(r){ return !r.ownOnly; });
        state.ownShifts = recs.filter(function(r){ return r.ownOnly; });
        state.recVer = (state.recVer||0) + 1;
        invalidatePayCache();
        renderAll();
        if(PERM.checkInFlow) renderCheckCard();
        if($('tab-overview').style.display !== 'none') renderOverview();
        if($('tab-payroll').style.display !== 'none'){ calcPayroll(); renderCfgKenh(); }
        loadRequests();
      })
      .withFailureHandler(onFailure)
      .getShifts(AUTH.token);
  }

  /* ----------------- YÊU CẦU SỬA CA ----------------- */
  function loadRequests(){
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){ return; }
        state.requests = res.data || [];
        renderApprovals();
        renderMyRequests();
        renderOwnShifts();
        renderHistory(); // cập nhật badge "Chờ duyệt"
      })
      .withFailureHandler(function(){})
      .listRequests(AUTH.token);
  }
  // Map: mã ca -> yêu cầu đang chờ duyệt (để hiện badge)
  function pendingReqByShift(){
    var m = {};
    (state.requests||[]).forEach(function(q){ if(q.status==='cho_duyet') m[q.shiftId] = q; });
    return m;
  }
  /** Các trường nhân viên xin đổi: [tên trường, giá trị cũ, giá trị mới]. */
  function reqDiffs_(q){
    var rows = [], dc = reqDate_(q), add = function(k, o, n){ rows.push([k, o, n]); };
    if(dc) add('Ngày check-in', fmtDMY_(dc.from), fmtDMY_(dc.to));
    var outO = outDate_(dc ? dc.from : q.date, q.startOld, q.endOld), outN = outDate_(dc ? dc.to : q.date, q.startNew, q.endNew);
    if(outN && outO !== outN) add('Ngày check-out', outO ? fmtDMY_(outO) : '(chưa có)', fmtDMY_(outN));
    if(q.startNew !== q.startOld) add('Giờ bắt đầu', q.startOld||'(chưa có)', q.startNew||'(chưa có)');
    if(q.endNew !== q.endOld) add('Giờ kết thúc', q.endOld||'(chưa có)', q.endNew);
    if(q.positionNew && q.positionNew !== q.positionOld) add('Vị trí', q.positionOld||'(chưa có)', q.positionNew);
    if(q.channelNew && q.channelNew !== q.channelOld) add('Kênh', q.channelOld||'(chưa có)', q.channelNew);
    if(q.gmvStartNew !== q.gmvStartOld) add('GMV đầu ca', fmtVND(q.gmvStartOld)+'đ', fmtVND(q.gmvStartNew)+'đ');
    if(q.gmvEndNew !== q.gmvEndOld) add('GMV cuối ca', fmtVND(q.gmvEndOld)+'đ', fmtVND(q.gmvEndNew)+'đ');
    if(q.noteNew !== q.noteOld && noteText_(q.noteNew) !== noteText_(q.noteOld)) add('Ghi chú', noteText_(q.noteOld)||'(trống)', noteText_(q.noteNew)||'(trống)');
    return rows;
  }
  function reqDiffHTML(q){
    var rows = reqDiffs_(q);
    if(!rows.length) return '<div class="req-diff"><div class="req-diff-empty">Không có thay đổi nào được ghi nhận.</div></div>';
    return '<div class="req-changes-title">Thay đổi đề xuất</div><div class="req-diff">'+rows.map(function(d){ return diffRow_(d[0], d[1], d[2]); }).join('')+'</div>';
  }
  function diffRow_(label, oldV, newV){
    return '<div class="req-diff-row"><span class="req-diff-lbl">'+esc(label)+'</span>'
      + '<span class="req-old">'+esc(oldV)+'</span>'
      + '<span class="req-arrow">→</span>'
      + '<span class="req-new">'+esc(newV)+'</span></div>';
  }

  /** Ca qua đêm: ghi rõ ngày check-out sau giờ ra. */
  function nextDay_(date, start, end){ return (start && end && toMin(end) < toMin(start)) ? ' <span class="plus1d" title="Check-out ngày hôm sau">('+fmtDate(addDays_(date,1))+')</span>' : ''; }

  /** Hiển thị đầy đủ thông tin ca live hiện tại (trước khi duyệt), để người duyệt thấy toàn bộ bối cảnh
   *  chứ không chỉ riêng trường bị thay đổi. Dùng data q.shift (join sẵn từ backend listRequests). */
  function reqShiftCtxHTML(q){
    var s = q.shift;
    if(!s) return q.status==='cho_duyet' ? '<div class="req-del-hint">Ca #'+shiftCode(q.shiftId)+' không còn trong hệ thống. Bấm Từ chối để đóng yêu cầu này.</div>' : '';
    var noteRow = s.note
      ? '<div class="req-shift-ctx-note"><span class="k">Ghi chú hiện tại</span><span class="v">'+esc(s.note)+'</span></div>'
      : '';
    return '<div class="req-shift-ctx">'
      + '<div class="req-shift-ctx-title">Thông tin ca hiện tại '+codeTag(q.shiftId)+'</div>'
      + '<div class="req-shift-ctx-grid">'
        + '<div><span class="k">Ngày</span><span class="v">'+esc(fmtDate(s.date))+'</span></div>'
        + '<div><span class="k">Vị trí</span><span class="v">'+esc(s.position)+'</span></div>'
        + '<div><span class="k">Kênh</span><span class="v">'+esc(s.channel)+'</span></div>'
        + '<div><span class="k">Giờ live</span><span class="v">'+esc(s.start)+' – '+esc(s.end||'(đang live)')+nextDay_(s.date, s.start, s.end)+'</span></div>'
        + '<div><span class="k">GMV đầu ca</span><span class="v">'+fmtVND(s.gmvStart)+'đ</span></div>'
        + '<div><span class="k">GMV cuối ca</span><span class="v">'+fmtVND(s.gmvEnd)+'đ</span></div>'
        + noteRow
      + '</div>'
    + '</div>';
  }

  /* ----- Bảng yêu cầu chờ duyệt (Owner/Lead duyệt; Lead Live chỉ theo dõi) -----
   * Mỗi yêu cầu 1 dòng, cuộn trong khung, lọc theo kênh và tìm theo tên/mã ca.
   * Dòng đã tích được nhớ khi đổi bộ lọc, nhưng "Duyệt các mục đã chọn" CHỈ duyệt dòng đang hiện trên bảng. */
  var RQF = { ch:'', q:'', sel:{} };
  function reqPending_(){ return (state.requests||[]).filter(function(q){ return q.status==='cho_duyet' && q.canView && !q.mine; }); }
  function reqVisible_(pend){
    var code = codeQuery_(RQF.q), t = normName(RQF.q);
    return pend.filter(function(q){
      if(RQF.ch && q.channel !== RQF.ch) return false;
      return !t || normName(q.requester+' '+(q.shift ? q.shift.name : '')).indexOf(t) >= 0 || !!(code && shiftKey_(q.shiftId).indexOf(code) === 0);
    });
  }
  function reqPicked_(){ return reqVisible_(reqPending_()).filter(function(q){ return q.canApprove && RQF.sel[q.id]; }); }
  function posPill_(p){ return '<span class="pill '+(/host/i.test(p)?'host':'la')+'">'+(/host/i.test(p)?'Host':'Trợ live')+'</span>'; }
  function reqRowHTML_(q, bulk){
    var s = q.shift, del = s && wantsDelete_(q), diffs = reqDiffs_(q), other = s && normName(s.name) !== normName(q.requester);
    var now = !s ? '<span class="rq-warn">Ca không còn trong hệ thống. Bấm Từ chối để đóng yêu cầu.</span>'
      : '<div class="rq-time">'+esc(s.start)+' – '+esc(s.end||'(đang live)')+nextDay_(s.date, s.start, s.end)+'</div>'
        + '<div class="rq-sub"><span>GMV đầu '+fmtVND(s.gmvStart)+'đ ·</span> <span>cuối '+fmtVND(s.gmvEnd)+'đ</span></div>'
        + (s.note ? '<div class="rq-sub rq-note">Ghi chú: '+esc(s.note)+'</div>' : '');
    var chg = (diffs.length ? diffs.map(function(d){
        var note = d[0]==='Ghi chú', v = d[0]==='Vị trí' ? function(x){ return /host/i.test(x) ? 'Host' : /^\(/.test(x) ? x : 'Trợ live'; } : String;
        return '<div class="rq-chg'+(note?' note':'')+'"><span class="k">'+esc(d[0])+'</span><span>'+(note && d[1]==='(trống)' ? '' : '<span class="req-old">'+esc(v(d[1]))+'</span> <span class="req-arrow">→</span> ')+'<span class="req-new">'+esc(v(d[2]))+'</span></span></div>';
      }).join('') : '<span class="rq-sub">Không có thay đổi nào được ghi nhận.</span>')
      + (q.canApprove && del ? '<div class="rq-warn"><b>Xin xoá ca.</b> Bấm Duyệt chỉ lưu ghi chú, ca vẫn còn.</div>' : '');
    var act = q.canApprove
      ? '<div class="rq-btns"><button type="button" class="btn-approve" data-approve="'+esc(q.id)+'">✓ Duyệt</button><button type="button" class="btn-reject" data-reject="'+esc(q.id)+'">✕ Từ chối</button>'
        + (del && PERM.canDel ? '<button type="button" class="btn-reqdel" data-reqdel="'+esc(q.shiftId)+'">🗑 Xoá ca</button>' : '')+'</div>'
      : '<span class="rq-sub">👁 Chờ Owner/Lead duyệt</span>';
    return '<tr class="rq-row'+(RQF.sel[q.id] && q.canApprove && bulk ? ' on' : '')+'" data-rq="'+esc(q.id)+'">'
      + (bulk ? '<td class="rq-cb">'+(q.canApprove ? '<input type="checkbox" class="req-bulk-cb" value="'+esc(q.id)+'" aria-label="Chọn yêu cầu của '+esc(q.requester)+', ca '+shiftCode(q.shiftId)+'"'+(RQF.sel[q.id]?' checked':'')+'>' : '')+'</td>' : '')
      + '<td class="rq-who"><b>'+esc(q.requester)+'</b>'+(s ? ' '+posPill_(s.position) : '')+'<div class="rq-sub">Gửi '+esc(fmtDate(q.submittedAt))+' '+esc((q.submittedAt||'').slice(11,16))+(other ? ' · ca của '+esc(s.name) : '')+'</div></td>'
      + '<td class="rq-ca"><span class="chan"><span class="dot" style="background:'+channelColor(q.channel)+'"></span>'+esc(q.channel)+'</span><div class="rq-sub">'+esc(fmtDate(q.date))+' '+codeTag(q.shiftId)+'</div></td>'
      + '<td class="rq-now">'+now+'</td><td class="rq-diff">'+chg+'</td>'
      + '<td class="rq-act">'+act+'</td></tr>';
  }
  function renderApprovals(){
    var card = $('reqApproveCard'); if(!card) return;
    var pend = reqPending_();
    // Badge số đếm trên nút tab "Chấm công"
    var badge = $('dashTabBadge');
    if(badge){
      if(pend.length){ badge.textContent = pend.length; badge.style.display=''; }
      else badge.style.display='none';
    }
    var keep = {}; pend.forEach(function(q){ if(RQF.sel[q.id]) keep[q.id] = 1; }); RQF.sel = keep;
    if(!pend.length){ card.style.display='none'; RQF.ch = ''; RQF.q = ''; if($('reqQ')) $('reqQ').value = ''; return; }
    card.style.display='';
    $('reqApproveCount').textContent = pend.length;

    var cnt = {}; pend.forEach(function(q){ cnt[q.channel] = (cnt[q.channel]||0) + 1; });
    if(RQF.ch && !cnt[RQF.ch]) cnt[RQF.ch] = 0; // kênh vừa duyệt hết: giữ nguyên bộ lọc, không tự nhảy sang kênh khác
    var chans = Object.keys(cnt).sort(function(a,b){ return cnt[b]-cnt[a] || a.localeCompare(b,'vi'); });
    $('reqChannel').innerHTML = '<option value="">Tất cả kênh ('+pend.length+')</option>'+chans.map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+' ('+cnt[c]+')</option>'; }).join('');
    $('reqChannel').value = RQF.ch;
    $('reqChannel').style.display = chans.length > 1 ? '' : 'none';

    var rows = reqVisible_(pend), bulk = pend.filter(function(q){ return q.canApprove; }).length > 1, el = $('reqApproveList');
    $('reqBulkToolbar').style.display = bulk && rows.some(function(q){ return q.canApprove; }) ? '' : 'none';
    if(!rows.length){
      el.innerHTML = '<div class="empty">'+(RQF.q ? 'Không có yêu cầu nào khớp “'+esc(RQF.q)+'”'+(RQF.ch?' ở kênh '+esc(RQF.ch):'')+'.' : 'Kênh '+esc(RQF.ch)+' không còn yêu cầu chờ duyệt.')
        + '<br><button type="button" class="btn-ghost" id="reqClear" style="margin-top:10px">Xem tất cả yêu cầu</button></div>';
      reqBulkSync_(); return;
    }
    var old = el.querySelector('.rq-scroll'), top = old ? old.scrollTop : 0;
    el.innerHTML = '<div class="table-scroll rq-scroll" tabindex="0" role="region" aria-label="Danh sách yêu cầu chờ duyệt"><table class="rq-table"><thead><tr>'+(bulk?'<th class="rq-cb"></th>':'')
      + '<th>Nhân sự</th><th>Ca</th><th>Đang ghi nhận</th><th>Xin đổi thành</th><th class="rq-act">Thao tác</th></tr></thead><tbody>'
      + rows.map(function(q){ return reqRowHTML_(q, bulk); }).join('')+'</tbody></table></div>';
    el.querySelector('.rq-scroll').scrollTop = top;
    reqBulkSync_();
  }
  /** Đổi bộ lọc: vẽ lại từ đầu bảng. */
  function reqFilter_(ch, q){ RQF.ch = ch; RQF.q = q; var s = document.querySelector('#reqApproveList .rq-scroll'); if(s) s.scrollTop = 0; renderApprovals(); }
  /** Số đang chọn, ô "Chọn tất cả" và nút duyệt: tính theo các dòng đang hiện. */
  function reqBulkSync_(){
    var can = reqVisible_(reqPending_()).filter(function(q){ return q.canApprove; }).length, n = reqPicked_().length, all = $('reqSelectAll');
    $('reqSelectAllTxt').textContent = 'Chọn tất cả'+((RQF.ch||RQF.q) ? ' ('+can+' dòng đang lọc)' : ' ('+can+')');
    $('reqBulkCount').textContent = n + ' mục đã chọn';
    $('reqBulkApproveBtn').disabled = !n;
    all.checked = can > 0 && n === can; all.indeterminate = n > 0 && n < can;
  }
  function bindReqTable_(){
    if(!$('reqApproveList')) return;
    $('reqChannel').addEventListener('change', function(){ reqFilter_(this.value, RQF.q); });
    $('reqQ').addEventListener('input', function(){ reqFilter_(RQF.ch, this.value.trim()); });
    $('reqApproveList').addEventListener('click', function(e){
      var t = e.target.closest('button'); if(!t) return;
      if(t.id === 'reqClear'){ $('reqQ').value = ''; reqFilter_('', ''); }
      else if(t.hasAttribute('data-approve')) approveReq(t.getAttribute('data-approve'));
      else if(t.hasAttribute('data-reject')) rejectReq(t.getAttribute('data-reject'));
      else if(t.hasAttribute('data-reqdel')) removeShift(t.getAttribute('data-reqdel'));
    });
    $('reqApproveList').addEventListener('change', function(e){
      var c = e.target; if(!c.classList.contains('req-bulk-cb')) return;
      if(c.checked) RQF.sel[c.value] = 1; else delete RQF.sel[c.value];
      c.closest('tr').classList.toggle('on', c.checked); reqBulkSync_();
    });
    $('reqSelectAll').addEventListener('change', function(){
      var on = this.checked;
      reqVisible_(reqPending_()).forEach(function(q){ if(!q.canApprove) return; if(on) RQF.sel[q.id] = 1; else delete RQF.sel[q.id]; });
      renderApprovals();
    });
    $('reqBulkApproveBtn').addEventListener('click', function(){
      var L = reqPicked_(); if(!L.length) return;
      var xin = L.filter(function(q){ return q.shift && wantsDelete_(q); }).length, by = {};
      L.forEach(function(q){ by[q.channel] = (by[q.channel]||0) + 1; });
      confirmDialog('Duyệt '+L.length+' yêu cầu đã chọn? Dữ liệu các ca sẽ được cập nhật.\n'+Object.keys(by).map(function(c){ return c+': '+by[c]; }).join(' · ')
        +(xin?'\n\n⚠ Có '+xin+' yêu cầu xin xoá ca. Duyệt hàng loạt không xoá ca, bạn cần bấm Xoá ca ở từng yêu cầu đó.':''), function(){
        bulkApproveRequests(L.map(function(q){ return q.id; }));
      });
    });
  }
  /** Server đã nhận: bỏ dòng khỏi bảng ngay, không đợi tải lại toàn bộ ca. */
  function reqDone_(id, status){ (state.requests||[]).forEach(function(q){ if(q.id===id) q.status = status; }); renderApprovals(); }
  function bulkApproveRequests(ids){
    overlay(true);
    var i = 0, okCount = 0, failCount = 0;
    function next(){
      if(i >= ids.length){
        overlay(false);
        toast('✓ Đã duyệt '+okCount+'/'+ids.length+' yêu cầu.'+(failCount ? (' Lỗi '+failCount+'.') : ''));
        renderApprovals();
        loadShifts();
        return;
      }
      var id = ids[i++];
      approveOne_(id, function(res){
          if(authGate(res)) { overlay(false); return; }
          if(res && res.success){ okCount++; (state.requests||[]).forEach(function(q){ if(q.id===id) q.status = 'da_duyet'; }); } else failCount++;
          next();
        }, function(){ failCount++; next(); });
    }
    next();
  }

  // Danh sách yêu cầu của tôi (Nhân viên xem trạng thái)
  function renderMyRequests(){
    var card = $('myReqCard'); if(!card) return;
    if(!PERM.checkInFlow){ card.style.display='none'; return; }
    var mine = (state.requests||[]).filter(function(q){ return q.mine; }).slice(0,8);
    if(!mine.length){ card.style.display='none'; return; }
    card.style.display='';
    $('myReqList').innerHTML = mine.map(function(q){
      var st = q.status==='cho_duyet' ? '<span class="req-badge pending">⏳ Chờ duyệt</span>'
             : q.status==='da_duyet'  ? '<span class="req-badge ok">✓ Đã duyệt</span>'
             : '<span class="req-badge no">✕ Bị từ chối</span>';
      var reason = (q.status==='tu_choi' && q.rejectReason) ? '<div class="req-reason">Lý do: '+esc(q.rejectReason)+'</div>' : '';
      var ctx = (q.status==='cho_duyet') ? reqShiftCtxHTML(q) : '';
      return '<div class="myreq-item">'
        + '<div class="myreq-top"><span>'+esc(fmtDate(q.date))+' · '+esc(q.channel)+' · #'+shiftCode(q.shiftId)+'</span>'+st+'</div>'
        + ctx + reqDiffHTML(q) + reason
      + '</div>';
    }).join('');
  }

  /** Duyệt 1 yêu cầu. Có đổi ngày thì đổi ngày của ca trước; đổi không được thì dừng, yêu cầu vẫn chờ duyệt. */
  function approveOne_(id, okFn, errFn){
    var q = (state.requests||[]).filter(function(x){ return x.id===id; })[0], dc = reqDate_(q), s = q && q.shift;
    var approve = function(){ google.script.run.withSuccessHandler(okFn).withFailureHandler(errFn).approveRequest(AUTH.token, id); };
    if(!dc || !s || s.date === dc.to){ approve(); return; }
    google.script.run.withSuccessHandler(function(res){
      if(!res || !res.success){ okFn(res || { success:false }); return; }
      approve();
    }).withFailureHandler(errFn).updateShift(AUTH.token, q.shiftId, { date:dc.to, name:s.name, position:s.position, channel:s.channel, start:q.startNew||s.start, end:q.endNew||s.end, gmvStart:q.gmvStartNew, gmvEnd:q.gmvEndNew, note:s.note });
  }
  function approveReq(id){
    var dc = reqDate_((state.requests||[]).filter(function(x){ return x.id===id; })[0]);
    confirmDialog('Duyệt yêu cầu này? Dữ liệu ca sẽ được cập nhật.'+(dc ? '\nCa sẽ chuyển từ ngày '+fmtDMY_(dc.from)+' sang ngày '+fmtDMY_(dc.to)+'.' : ''), function(){
      overlay(true);
      approveOne_(id, function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Duyệt thất bại.', true); if(dc) loadShifts(); return; }
        toast('Đã duyệt yêu cầu.');
        reqDone_(id, 'da_duyet');
        loadShifts();
      }, function(err){ onFailure(err); if(dc) loadShifts(); });
    });
  }
  var _rejectId = null;
  function rejectReq(id){
    _rejectId = id;
    if($('rj_reason')) $('rj_reason').value = '';
    if($('rejectModal')) $('rejectModal').style.display = 'flex';
    setTimeout(function(){ try{ $('rj_reason').focus(); }catch(e){} }, 50);
  }
  function closeRejectModal(){ if($('rejectModal')) $('rejectModal').style.display='none'; _rejectId = null; }
  function submitReject(){
    if(!_rejectId) return;
    var id = _rejectId;
    var reason = $('rj_reason') ? $('rj_reason').value.trim() : '';
    closeRejectModal();
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false);
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Từ chối thất bại.', true); return; }
      toast('Đã từ chối yêu cầu.');
      reqDone_(id, 'tu_choi');
      loadRequests();
    }).withFailureHandler(onFailure).rejectRequest(AUTH.token, id, reason);
  }

  // Mở form yêu cầu sửa (Nhân viên)
  /* ----- Ngày check-in / check-out -----
   * Hệ thống chỉ lưu NGÀY CHECK-IN; ngày check-out tự suy ra: giờ ra nhỏ hơn giờ vào thì là ngày hôm sau. */
  function addDays_(iso, n){ var d = new Date(String(iso).slice(0,10)+'T00:00:00Z'); if(isNaN(d.getTime())) return ''; d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); }
  function outDate_(date, start, end){ return (date && start && end) ? addDays_(date, toMin(end) < toMin(start) ? 1 : 0) : ''; }
  function fmtDMY_(iso){ var p = String(iso).slice(0,10).split('-'); return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : ''; }
  function todayVN_(){ return new Date(Date.now()+7*3600000).toISOString().slice(0,10); }
  /** Check-in 23:46–23:59 được làm tròn thành 00:00 nhưng ngày vẫn ghi ngày cũ -> trả về ngày đúng, '' nếu ca bình thường. */
  function wrongDay_(r){
    var c = String((r && r.createdAt)||''); if(!r || r.start !== '00:00' || c.slice(0,10) !== r.date) return '';
    return toMin(c.slice(11,16)) > 1425 ? addDays_(r.date, 1) : '';
  }
  /* Form không còn cho nhân viên đổi ngày check-in. Giữ phần đọc mẫu này để duyệt đúng các yêu cầu đổi ngày đã gửi trước đó (ngày nằm ở đầu ghi chú). */
  var RE_DOI_NGAY = /^\[Đổi ngày ca: (\d{2})\/(\d{2})\/(\d{4}) → (\d{2})\/(\d{2})\/(\d{4})\]\s*/;
  function noteText_(s){ return String(s||'').replace(RE_DOI_NGAY, ''); }
  function reqDate_(q){
    if(!q || q.noteNew === q.noteOld) return null;
    var m = String(q.noteNew||'').match(RE_DOI_NGAY); if(!m) return null;
    var x = { from: m[3]+'-'+m[2]+'-'+m[1], to: m[6]+'-'+m[5]+'-'+m[4] };
    return (addDays_(x.to,0) === x.to && x.from !== x.to) ? x : null;
  }

  var _rqOutTouched = false;
  function rqTimes_(){
    var x = { date:$('rq_date').value, start:$('rq_start').value, outDate:$('rq_outDate').value, end:$('rq_end').value, err:'', min:null };
    if(!x.start){ x.err = 'Nhập giờ check-in.'; return x; }
    if(!x.end){ x.err = 'Nhập giờ check-out.'; return x; }
    if(!x.outDate){ x.err = 'Nhập ngày check-out.'; return x; }
    x.min = Math.round((Date.parse(x.outDate+'T00:00:00Z') - Date.parse(x.date+'T00:00:00Z'))/60000) + toMin(x.end) - toMin(x.start);
    if(x.min < 0) x.err = 'Check-out đang trước giờ check-in ('+x.start+' ngày '+fmtDate(x.date)+'). Sửa lại giờ check-out.';
    else if(x.min >= 1440) x.err = 'Ca đang dài '+fmtDur(x.min/60)+'. Kiểm tra lại ngày và giờ check-out.';
    else if(x.outDate > todayVN_()) x.err = 'Ngày check-out đang ở tương lai. Kiểm tra lại giờ check-out.';
    return x;
  }
  function rqRefresh_(e){
    var id = e && e.target ? e.target.id : '';
    if(id === 'rq_outDate') _rqOutTouched = !!$('rq_outDate').value;
    else if(!_rqOutTouched) $('rq_outDate').value = outDate_($('rq_date').value, $('rq_start').value, $('rq_end').value);
    var x = rqTimes_(), el = $('rq_dur');
    el.className = 'rq-dur' + (x.err ? ' bad' : '');
    el.textContent = x.err || ('Thời lượng ca: '+fmtDur(x.min/60)+(x.outDate !== x.date ? ' · qua đêm, check-out ngày '+fmtDate(x.outDate) : ''));
  }
  function openReqForm(shiftId){
    var r = findShift_(shiftId);
    if(!r){ toast('Không tìm thấy ca.', true); return; }
    $('rq_shiftId').value = shiftId;
    $('rq_info').innerHTML = esc(fmtDate(r.date)) + ' · ' + esc(r.channel) + ' · ' + esc(r.position);
    if($('rq_position')) $('rq_position').value = (r.position === 'LA') ? 'LA' : 'Host Live';
    if($('rq_channel')){
      var reqCh = state.clockChannels || state.channels, opts = reqCh.map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('');
      $('rq_channel').innerHTML = opts;
      if(reqCh.indexOf(r.channel) >= 0){
        $('rq_channel').value = r.channel;
      } else if(r.channel){
        $('rq_channel').insertAdjacentHTML('beforeend', '<option value="'+esc(r.channel)+'">'+esc(r.channel)+' (đã xoá)</option>');
        $('rq_channel').value = r.channel;
      }
    }
    $('rq_date').value = r.date; $('rq_dateView').textContent = fmtDMY_(r.date); // ngày check-in tự ghi lúc check-in, không cho sửa
    $('rq_outDate').min = r.date; $('rq_outDate').max = addDays_(r.date, 1);
    $('rq_openHint').style.display = r.open ? '' : 'none';
    $('rq_start').value = r.start || '';
    $('rq_end').value = r.open ? '' : (r.end||'');
    $('rq_outDate').value = r.open ? '' : outDate_(r.date, r.start, r.end); _rqOutTouched = false;
    var wd = wrongDay_(r);
    $('rq_wrongDay').style.display = wd ? '' : 'none';
    if(wd) $('rq_wrongDay').innerHTML = 'Bạn check-in lúc '+esc(String(r.createdAt).slice(11,16))+' ngày '+fmtDate(r.date)+', giờ vào được làm tròn thành 00:00 nên ca này phải là ngày <b>'+fmtDate(wd)+'</b>. Nhắn lead mã ca <b>#'+shiftCode(r.id)+'</b> để đổi ngày.';
    $('rq_gmvStart').value = r.gmvStart ? fmtVND(r.gmvStart) : '';
    $('rq_gmvEnd').value = r.gmvEnd ? fmtVND(r.gmvEnd) : '';
    $('rq_note').value = noteText_(r.note);
    rqRefresh_();
    $('reqModal').style.display = 'flex';
  }
  function closeReqForm(){ $('reqModal').style.display='none'; }
  function submitReqForm(){
    var shiftId = $('rq_shiftId').value, r = findShift_(shiftId), t = rqTimes_();
    if(!r){ toast('Không tìm thấy ca.', true); return; }
    if(t.err){ toast(t.err, true); return; }
    var note = $('rq_note').value.trim(), oldNote = r.note || '';
    if(note === noteText_(oldNote).trim()) note = oldNote; // không đụng vào ghi chú
    var payload = {
      position: $('rq_position') ? $('rq_position').value : '',
      channel: $('rq_channel') ? $('rq_channel').value : '',
      start: $('rq_start') ? $('rq_start').value.trim() : '',
      end: $('rq_end').value.trim(),
      gmvStart: parseVND($('rq_gmvStart').value),
      gmvEnd: parseVND($('rq_gmvEnd').value),
      note: note
    };
    $('rq_submit').disabled = true;
    google.script.run.withSuccessHandler(function(res){
      $('rq_submit').disabled = false;
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Gửi yêu cầu thất bại.', true); return; }
      toast('Đã gửi yêu cầu, chờ cấp trên duyệt.');
      closeReqForm();
      loadRequests();
    }).withFailureHandler(function(e){ $('rq_submit').disabled=false; onFailure(e); }).submitEditRequest(AUTH.token, shiftId, payload);
  }

  /* ----------------- Lưu (thêm/sửa) ----------------- */
  function submitForm(){
    var name;
    if(PERM.lockName){
      name = AUTH.staff;                              // Nhân viên: tên cố định
    } else {
      var nameSel = $('f_nameSelect').value;
      name = (nameSel === '__new__') ? $('f_nameNew').value.trim() : nameSel;
    }
    var gmvStart = parseVND($('f_gmvStart').value);
    var gmvEnd = parseVND($('f_gmvEnd').value);
    var rec = {
      date: $('f_date').value,
      name: name,
      position: $('f_position').value,
      channel: $('f_channel').value,
      start: $('f_start').value,
      end: $('f_end').value,
      gmvStart: gmvStart,
      gmvEnd: gmvEnd,
      note: $('f_note').value.trim()
    };
    if(!rec.name){
      toast('Vui lòng chọn nhân sự, hoặc chọn "Nhân sự mới" và nhập tên.', true);
      return;
    }
    if(!rec.date || !rec.start || !rec.end){
      toast('Vui lòng nhập đủ: ngày, giờ bắt đầu và kết thúc.', true);
      return;
    }
    if(!rec.channel){
      toast('Vui lòng chọn kênh.', true);
      return;
    }
    if(gmvEnd < gmvStart){
      toast('GMV cuối ca phải ≥ GMV đầu ca. Kiểm tra lại số liệu.', true);
      return;
    }

    setBtnLoading(true);
    var handler = function(res){
      setBtnLoading(false);
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Lưu thất bại.', true); return; }
      toast(state.editingId ? 'Đã cập nhật ca live.' : 'Đã lưu ca live.');
      resetForm();
      loadShifts();
      loadStaff();
    };

    if(state.editingId){
      google.script.run.withSuccessHandler(handler).withFailureHandler(onFailure)
        .updateShift(AUTH.token, state.editingId, rec);
    } else {
      google.script.run.withSuccessHandler(handler).withFailureHandler(onFailure)
        .addShift(AUTH.token, rec);
    }
  }

  /* ----------------- Sửa ----------------- */
  function startEdit(id){
    var r = state.records.filter(function(x){ return x.id===id; })[0];
    if(!r) return;
    state.editingId = id;
    // FIX: Owner/Lead có PERM.showForm=false nên form khai báo mặc định BỊ ẨN.
    // Khi bấm ✎ Sửa, cần MỞ form ra để populate + cho user chỉnh, nếu không sẽ tưởng như nút không hoạt động.
    $('manualFormCard').style.display = '';
    $('colForm').style.display = '';
    $('grid-dashboard').classList.remove('noform');

    $('f_date').value = r.date;
    renderNameOptions();
    var sel = $('f_nameSelect');
    var exists = Array.prototype.some.call(sel.options, function(o){ return o.value === r.name; });
    if(exists){
      sel.value = r.name;
      $('f_nameNew').style.display = 'none';
    } else {
      sel.value = '__new__';
      $('f_nameNew').style.display = 'block';
      $('f_nameNew').value = r.name;
    }
    $('f_position').value = r.position;
    if(r.channel && state.channels.indexOf(r.channel) < 0){
      $('f_channel').insertAdjacentHTML('beforeend', '<option value="'+esc(r.channel)+'">'+esc(r.channel)+' (đã xoá)</option>');
    }
    $('f_channel').value = r.channel;
    $('f_start').value = r.start;
    $('f_end').value = r.end;
    // Dữ liệu mới có GMV đầu/cuối; bản ghi cũ chỉ có GMV tổng -> đưa vào ô cuối để không mất.
    if(r.gmvStart || r.gmvEnd){
      $('f_gmvStart').value = r.gmvStart ? fmtVND(r.gmvStart) : '';
      $('f_gmvEnd').value = r.gmvEnd ? fmtVND(r.gmvEnd) : '';
    } else {
      $('f_gmvStart').value = '';
      $('f_gmvEnd').value = r.gmv ? fmtVND(r.gmv) : '';
    }
    $('f_note').value = r.note;
    document.body.classList.add('editing');
    $('saveLabel').textContent = 'Cập nhật ca';
    updateDuration();
    updateGmv();
    $('f_nameSelect').scrollIntoView({behavior:'smooth', block:'center'});
  }
  function resetForm(){
    state.editingId = null;
    document.body.classList.remove('editing');
    $('saveLabel').textContent = 'Lưu ca làm';
    $('f_nameSelect').value = '';
    $('f_nameNew').value = '';
    $('f_nameNew').style.display = 'none';
    $('f_start').value=''; $('f_end').value='';
    $('f_gmvStart').value=''; $('f_gmvEnd').value=''; $('f_note').value='';
    updateDuration();
    updateGmv();
    // FIX: Ẩn form lại nếu vai trò không dùng form thường xuyên (Owner/Lead — chỉ mở khi Sửa).
    // Nếu cũng không có check-in flow (Staff mới cần) thì ẩn luôn cột trái.
    if(!PERM.showForm){
      $('manualFormCard').style.display = 'none';
      if(!PERM.checkInFlow){
        $('colForm').style.display = 'none';
        $('grid-dashboard').classList.add('noform');
      }
    }
  }

  /* ===================== MÃ CA & THẺ CA =====================
   * Mã ca lấy từ mã định danh có sẵn của ca nên không đổi khi sửa ngày, kênh hay giờ; mọi người nhìn thấy cùng 1 mã. */
  function shiftKey_(id){
    var s = String(id==null?'':id), hex = s.replace(/-/g,'');
    if(/^[0-9a-f]{32}$/i.test(hex)) return hex.toUpperCase();
    var h = 2166136261; for(var i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ('0000000'+(h>>>0).toString(16)).slice(-8).toUpperCase();
  }
  function shiftCode(id){ var k = shiftKey_(id); return k.slice(0,4)+'-'+k.slice(4,8); }
  function codeTag(id){ return '<button type="button" class="sh-code" data-code="'+esc(id)+'" title="Mở thẻ ca">#'+shiftCode(id)+'</button>'; }
  /** Chuỗi đang gõ có phải mã ca không (từ 4 ký tự, có số hoặc dấu #/-). Trả '' nếu không phải. */
  function codeQuery_(q){
    q = String(q||'').trim(); var k = q.replace(/[#\-\s]/g,'');
    return /^[0-9a-f]{4,32}$/i.test(k) && (/\d/.test(k) || /^#|-/.test(q)) ? k.toUpperCase() : '';
  }
  function findShift_(id){ return state.records.concat(state.ownShifts||[]).filter(function(x){ return x.id===id; })[0] || null; }
  function pendReqOf_(id){ return pendingReqByShift()[id] || null; }
  /** Nhân viên ghi chú xin xoá/huỷ ca: hệ thống không tự xoá khi duyệt, phải bấm Xoá ca. */
  function wantsDelete_(q){
    if(!q || q.noteNew === q.noteOld) return false;
    var t = String(q.noteNew||''); if(t.normalize) t = t.normalize('NFC');
    return /(?:xoá|xóa|xoa|huỷ|hủy)\s+(?:(?:giúp|giùm|dùm|hộ|bỏ|đi|em|e|mình|cho|cái|1|một|2|hai)\s+)*ca(?![a-zà-ỹ])/i.test(t);
  }
  function copyCode_(id){
    var t = shiftCode(id), done = function(){ toast('Đã chép mã ca '+t+'.'); };
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function(){ prompt('Mã ca:', t); }); else prompt('Mã ca:', t);
  }
  var _shiftOpen = null;
  function openShiftCard(id){
    var r = findShift_(id); if(!r){ toast('Ca này không còn trong hệ thống hoặc ngoài phạm vi của bạn.', true); return; }
    _shiftOpen = id;
    var ed = PERM.canEdit && !r.ownOnly, q = pendReqOf_(id), gw = AUTH.role !== 'staff' ? getGmvWarnings()[id] : null;
    $('dm_title').textContent = 'Ca #'+shiftCode(id);
    $('dm_info').innerHTML = '<b>'+esc(r.name)+'</b> <span class="pill '+(r.position==='Host Live'?'host':'la')+'">'+esc(r.position)+'</span>'
      + '<div class="dm-sub">'+esc(r.channel)+' · '+fmtDateLong(r.date)+' · '+esc(r.start)+'–'+(r.open?'<span class="badge-live">đang live</span>':esc(r.end)+nextDay_(r.date, r.start, r.end)+' · '+fmtDur(r.hours)+' · GMV ca '+fmtVND(r.gmv)+'đ')+(r.createdAt?'<br>Check-in lúc '+esc(r.createdAt):'')+'</div>'
      + (r.note && !ed ? '<div class="dm-sub">Ghi chú: '+esc(r.note)+'</div>' : '');
    $('dm_alert').innerHTML = (q ? '<div class="dm-req">⏳ Đang có yêu cầu sửa của '+esc(q.requester)+(wantsDelete_(q)?': <b>xin xoá ca</b>':'')+(reqDate_(q)?': <b>đổi sang ngày '+fmtDate(reqDate_(q).to)+'</b>':'')+(q.noteNew!==q.noteOld && noteText_(q.noteNew)?' ("'+esc(noteText_(q.noteNew))+'")':'')+'</div>' : '')
      + (gw ? '<div class="gmv-warn"><b>⚠ Kiểm tra số GMV</b><ul>'+gw.map(function(m){ return '<li>'+esc(m)+'</li>'; }).join('')+'</ul></div>' : '');
    var wd = wrongDay_(r); if(wd) $('dm_alert').innerHTML += '<div class="dm-req">Check-in lúc '+esc(String(r.createdAt).slice(11,16))+' ngày '+fmtDate(r.date)+', giờ vào làm tròn thành 00:00 nên ca này phải là ngày <b>'+fmtDate(wd)+'</b>.'+(ed?' <button type="button" class="btn-ghost" id="dm_fixDay">Đổi sang ngày '+fmtDate(wd)+'</button>':'')+'</div>';
    if($('dm_fixDay')) $('dm_fixDay').onclick = function(){ $('dm_date').value = wd; dmDur_(); toast('Đã điền ngày '+fmtDate(wd)+'. Bấm Lưu thay đổi để áp dụng.'); };
    $('dm_form').style.display = ed ? '' : 'none';
    if(ed){
      $('dm_channel').innerHTML = (state.channels.indexOf(r.channel)<0 ? [r.channel] : []).concat(state.channels).map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('');
      $('dm_channel').value = r.channel; $('dm_position').value = r.position; $('dm_date').value = r.date; $('dm_start').value = r.start; $('dm_end').value = r.end || '';
      var old = !r.gmvStart && !r.gmvEnd; // ca cũ chỉ có GMV tổng
      $('dm_gmvStart').value = fmtVND(old ? 0 : r.gmvStart); $('dm_gmvEnd').value = r.open ? '' : fmtVND(old ? r.gmv : r.gmvEnd); $('dm_note').value = r.note || '';
    }
    if(ed) dmDur_();
    $('dm_save').style.display = ed ? '' : 'none';
    $('dm_del').style.display = (PERM.canDel && !r.ownOnly) ? '' : 'none';
    $('dm_photo').style.display = (r.hasStartPhoto || r.hasEndPhoto) ? '' : 'none';
    $('shiftModal').style.display = 'flex';
  }
  function dmDur_(){
    var d = $('dm_date').value, s = $('dm_start').value, e = $('dm_end').value, el = $('dm_dur');
    el.textContent = (d && s && e) ? 'Thời lượng ca: '+fmtDur(calcHours(s, e))+(toMin(e) < toMin(s) ? ' · qua đêm, check-out ngày '+fmtDate(addDays_(d,1)) : ' · check-out cùng ngày') : '';
  }
  function closeShiftCard(){ $('shiftModal').style.display = 'none'; _shiftOpen = null; }
  function saveShiftCard(){
    var id = _shiftOpen, r = findShift_(id); if(!r) return;
    var rec = { date:$('dm_date').value, name:r.name, position:$('dm_position').value, channel:$('dm_channel').value, start:$('dm_start').value, end:$('dm_end').value,
      gmvStart:parseVND($('dm_gmvStart').value), gmvEnd:parseVND($('dm_gmvEnd').value), note:$('dm_note').value.trim() };
    if(!rec.date || !rec.start){ toast('Nhập ngày và giờ bắt đầu.', true); return; }
    if(!rec.end){ toast(r.open ? 'Ca đang live. Nhập giờ kết thúc nếu muốn đóng ca này.' : 'Nhập giờ kết thúc.', true); return; }
    if(rec.gmvEnd < rec.gmvStart){ toast('GMV cuối ca phải lớn hơn hoặc bằng GMV đầu ca.', true); return; }
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false); if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Lưu thất bại.', true); return; }
      closeShiftCard(); toast('Đã cập nhật ca #'+shiftCode(id)+'.'); loadShifts();
    }).withFailureHandler(onFailure).updateShift(AUTH.token, id, rec);
  }

  /* ----------------- Xoá ----------------- */
  /** Xoá ca. Nếu ca đang có yêu cầu chờ duyệt thì khép luôn yêu cầu đó, không để treo:
   *  nhân viên xin xoá -> ghi nhận đã duyệt; yêu cầu khác -> từ chối với lý do ca đã bị xoá. */
  function removeShift(id){
    var r = findShift_(id), q = pendReqOf_(id), byReq = q && q.canApprove && wantsDelete_(q);
    var msg = r ? 'Xoá hẳn ca #'+shiftCode(id)+'?\n'+r.name+' · '+r.position+' · '+r.channel+'\n'+fmtDate(r.date)+' · '+r.start+'–'+(r.open?'đang live':r.end)+' · '+fmtDur(r.hours)+' · GMV '+fmtVND(r.gmv)+'đ' : 'Xoá ca live này khỏi dữ liệu?';
    confirmDialog(msg+(q?'\n\n'+(byReq?'Yêu cầu xin xoá của nhân viên sẽ được ghi nhận là đã duyệt.':'Yêu cầu sửa đang chờ của ca này sẽ bị đóng.'):'')+'\n\nXoá rồi không khôi phục được.', function(){
      overlay(true);
      var fail = function(res, m){ overlay(false); if(authGate(res)) return; toast((res && res.error) || m, true); };
      var finish = function(){ overlay(false); toast('Đã xoá ca'+(r?' #'+shiftCode(id):'')+'.'); if(state.editingId === id) resetForm(); closeShiftCard(); loadShifts(); };
      var del = function(){
        google.script.run.withSuccessHandler(function(res){
          if(!res || !res.success){ fail(res, 'Xoá thất bại.'); if(byReq) loadShifts(); return; }
          if(q && q.canApprove && !byReq) google.script.run.withSuccessHandler(finish).withFailureHandler(finish).rejectRequest(AUTH.token, q.id, 'Ca đã bị xoá');
          else finish();
        }).withFailureHandler(function(err){ onFailure(err); if(byReq) loadShifts(); }).deleteShift(AUTH.token, id);
      };
      if(byReq) google.script.run.withSuccessHandler(function(res){ if(!res || !res.success){ fail(res, 'Không duyệt được yêu cầu.'); return; } del(); }).withFailureHandler(onFailure).approveRequest(AUTH.token, q.id);
      else del();
    }, {danger:true, okText:'Xoá ca'});
  }

  /* ----------------- Render ----------------- */
  function renderAll(){ renderSummary(); renderLiveNow(); renderApprovals(); renderMyRequests(); renderOwnShifts(); renderHistory(); renderBreakdown(); try{ renderAlerts(); }catch(e){} }

  // ── PANEL "ĐANG LIVE" ────────────────────────────────────────────
  // Thời gian đã live tính từ giờ bắt đầu ca tới hiện tại.
  function elapsedSince(dateIso, startStr){
    try{
      var p = String(dateIso).split('-'), t = String(startStr).split(':');
      var d = new Date(Number(p[0]), Number(p[1])-1, Number(p[2]), Number(t[0])||0, Number(t[1])||0);
      var mins = Math.floor((Date.now() - d.getTime())/60000);
      if(mins < 0) mins = 0;
      var h = Math.floor(mins/60), m = mins%60;
      return h>0 ? (h+'h'+('0'+m).slice(-2)) : (m+'m');
    }catch(e){ return ''; }
  }
  function renderLiveNow(){
    var el = $('liveNow'); if(!el) return;
    var open = state.records.filter(function(r){ return r.open; });
    if(!open.length){
      el.innerHTML = '<div class="live-empty">Hiện không có kênh nào đang live.</div>';
      return;
    }
    var byChan = {}, order = [];
    open.forEach(function(r){
      var c = String(r.channel).trim();
      if(!byChan[c]){ byChan[c] = []; order.push(c); }
      byChan[c].push(r);
    });
    order.sort();
    el.innerHTML = order.map(function(c){
      var people = byChan[c].slice().sort(function(a,b){
        // Host Live lên trước, rồi theo giờ bắt đầu
        var ha = (a.position==='Host Live')?0:1, hb = (b.position==='Host Live')?0:1;
        return ha-hb || String(a.start).localeCompare(String(b.start));
      });
      var ppl = people.map(function(r){
        var posCls = (r.position==='Host Live') ? 'host' : 'la';
        return '<div class="live-person">'
          + '<span class="pill '+posCls+'">'+esc(r.position)+'</span>'
          + '<span class="live-name">'+esc(r.name)+'</span>'
          + '<span class="live-meta">'
            + '<span class="live-checkin">🕐 '+esc(r.start)+'</span>'
            + '<span class="live-elapsed">⏱ '+elapsedSince(r.date, r.start)+'</span>'
            + (AUTH.role!=='staff' ? codeTag(r.id) : '')
          + '</span>'
          + '</div>';
      }).join('');
      return '<div class="live-card">'
        + '<div class="live-card-head">'
          + '<span class="chan"><span class="dot" style="background:'+channelColor(c)+'"></span>'+esc(c)+'</span>'
          + '<span class="live-count">'+people.length+' người</span>'
        + '</div>'
        + ppl
        + '</div>';
    }).join('');
  }

  // ── LỊCH SỬ CA LIVE — gom Ngày → Kênh, dạng thẻ ──────────────────
  function fmtDateLong(iso){
    var p = String(iso).split('-');
    if(p.length !== 3) return fmtDate(iso);
    var wd = '';
    try{
      var dObj = new Date(Number(p[0]), Number(p[1])-1, Number(p[2]));
      var names = ['Chủ Nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'];
      if(!isNaN(dObj.getTime())) wd = names[dObj.getDay()] + ', ';
    }catch(e){}
    return wd + p[2].slice(0,2) + '/' + p[1];
  }
  function shiftItemHTML(r, showActions, pend){
    // SAFETY NET: normalize start/end mỗi lần render — đề phòng state.records chưa được normalize
    // (VD chưa deploy, hoặc dữ liệu bị corrupt từ approveRequest). Đồng thời tự-sửa r để lần sau OK.
    var startD = normalizeShiftTime(r.start);
    var endD = normalizeShiftTime(r.end);
    var hoursD = r.hours;
    if(startD !== r.start){ r.start = startD; }
    if(endD !== r.end){ r.end = endD; }
    if(!r.open && startD && endD && (!hoursD || hoursD === 0)){
      hoursD = calcHours(startD, endD);
      r.hours = hoursD;
    }
    var posCls = (r.position==='Host Live') ? 'host' : 'la';
    var timeCell = r.open
      ? esc(startD)+' – <span class="badge-live">đang live</span>'
      : esc(startD)+' – '+esc(endD)+nextDay_(r.date, startD, endD);
    var photoBtn = (r.hasStartPhoto || r.hasEndPhoto)
      ? '<button class="act" title="Xem ảnh chấm công" data-photo="'+r.id+'" data-ps="'+(r.hasStartPhoto?1:0)+'" data-pe="'+(r.hasEndPhoto?1:0)+'">📷</button>' : '';
    var acts = (showActions && PERM.canEdit ? '<button class="act" title="Sửa" data-edit="'+r.id+'">✎</button>' : '')
             + (showActions && PERM.canDel ? '<button class="act del" title="Xoá" data-del="'+r.id+'">✕</button>' : '');
    // Nhân viên: nút "Yêu cầu sửa" cho ca của chính mình (hoặc badge nếu đang chờ duyệt)
    var isMine = (AUTH.role==='staff' || r.ownOnly) && (String(r.name).toLowerCase() === String(AUTH.staff).toLowerCase());
    var reqHtml = '';
    if(isMine){
      if(pend && pend[r.id]) reqHtml = '<span class="req-badge pending">⏳ Chờ duyệt</span>';
      else reqHtml = '<button class="act act-req" title="Yêu cầu sửa" data-req="'+r.id+'">✎ Yêu cầu sửa</button>';
    }
    var gw = (AUTH.role !== 'staff') ? (getGmvWarnings()[r.id] || null) : null;
    var warnHtml = gw ? '<div class="gmv-warn" title="'+esc(gw.join('\n'))+'"><b>⚠ Kiểm tra số GMV</b><ul>'+gw.map(function(m){ return '<li>'+esc(m)+'</li>'; }).join('')+'</ul></div>' : '';
    return '<div class="hist-item'+(r.open?' is-open':'')+(gw?' has-warn':'')+'">'
      + '<div class="hi-top">'
        + '<span class="pill '+posCls+'">'+esc(r.position)+'</span>'
        + '<span class="hi-name">'+esc(r.name)+'</span>'
        + (photoBtn+acts ? '<span class="hi-acts">'+photoBtn+acts+'</span>' : '')
      + '</div>'
      + '<div class="hi-meta">'
        + '<span class="hi-time">'+timeCell+'</span>'
        + '<span class="hi-dur">'+(r.open?'':('· '+fmtDur(hoursD)))+'</span>'
        + codeTag(r.id)
        + '<span class="hi-gmv">'+(r.open?'':(fmtVND(r.gmv)+'đ'))+'</span>'
      + '</div>'
      + warnHtml
      + (reqHtml ? '<div class="hi-req">'+reqHtml+'</div>' : '')
      + '</div>';
  }
  /** Lead tự đi live ở kênh mình không quản lý: danh sách ca gần đây của mình, chỉ xem và gửi yêu cầu sửa. */
  function renderOwnShifts(){
    var card = $('ownCard'); if(!card) return;
    var L = (state.ownShifts||[]).slice().sort(function(a,b){ return (b.date+b.start).localeCompare(a.date+a.start); }).slice(0,10);
    card.style.display = (PERM.checkInFlow && L.length) ? '' : 'none'; if(!L.length) return;
    var pend = pendingReqByShift();
    $('ownList').innerHTML = L.map(function(r){ return '<div class="own-d">'+fmtDate(r.date)+' · '+esc(r.channel)+'</div>'+shiftItemHTML(r, false, pend); }).join('');
    Array.prototype.forEach.call($('ownList').querySelectorAll('[data-photo]'),function(b){ b.onclick = function(){ viewPhotos(b.getAttribute('data-photo'), b.getAttribute('data-ps')==='1', b.getAttribute('data-pe')==='1'); }; });
    Array.prototype.forEach.call($('ownList').querySelectorAll('[data-req]'), function(b){ b.onclick = function(){ openReqForm(b.getAttribute('data-req')); }; });
  }
  function renderHistory(){
    var rows = getFiltered(); // đã sort giảm dần theo ngày+giờ
    $('emptyState').style.display = rows.length ? 'none' : 'block';
    var el = $('historyList'); if(!el) return;
    if(!rows.length){ el.innerHTML = ''; return; }
    var showActions = PERM.canEdit || PERM.canDel;
    var pend = pendingReqByShift();

    // gom theo ngày (giữ thứ tự giảm dần sẵn có)
    var byDate = {}, dateOrder = [];
    rows.forEach(function(r){ if(!byDate[r.date]){ byDate[r.date]=[]; dateOrder.push(r.date); } byDate[r.date].push(r); });

    // TỐI ƯU: chỉ vẽ N ngày gần nhất (mặc định 14), bấm "Xem thêm" để vẽ tiếp — tránh vẽ hàng nghìn thẻ làm chậm cả app
    var totalDays = dateOrder.length;
    var limit = state.histDays || 14;
    if(totalDays > limit) dateOrder = dateOrder.slice(0, limit);

    el.innerHTML = dateOrder.map(function(d){
      var dayRows = byDate[d];
      var dayGmv = dayRows.reduce(function(s,r){ return s + (r.open?0:(Number(r.gmv)||0)); }, 0);
      var dt = dayType(d);
      var dayBadge = (dt && dt.short) ? ' <span class="day-tag day-'+dt.key+'">'+dt.short+'</span>' : '';

      // gom tiếp theo kênh
      var byChan = {}, chanOrder = [];
      dayRows.forEach(function(r){ var c=String(r.channel).trim(); if(!byChan[c]){byChan[c]=[];chanOrder.push(c);} byChan[c].push(r); });
      chanOrder.sort();

      var chanBlocks = chanOrder.map(function(c){
        var crows = byChan[c];
        var cGmv = crows.reduce(function(s,r){ return s+(r.open?0:(Number(r.gmv)||0)); }, 0);
        var items = crows.map(function(r){ return shiftItemHTML(r, showActions, pend); }).join('');
        return '<div class="hist-chan">'
          + '<div class="hist-chan-head">'
            + '<span class="chan"><span class="dot" style="background:'+channelColor(c)+'"></span>'+esc(c)
              + ' <span class="hist-chan-n">('+crows.length+')</span></span>'
            + '<span class="hist-chan-gmv">'+fmtVND(cGmv)+'đ</span>'
          + '</div>'
          + '<div class="hist-items">'+items+'</div>'
        + '</div>';
      }).join('');

      return '<div class="hist-day">'
        + '<div class="hist-day-head">'
          + '<div class="hist-day-date">'+fmtDateLong(d)+dayBadge+'</div>'
          + '<div class="hist-day-gmv">'+fmtVND(dayGmv)+'đ</div>'
        + '</div>'
        + chanBlocks
      + '</div>';
    }).join('') + (totalDays > limit
      ? '<div style="text-align:center;margin:14px 0 4px"><button type="button" class="btn-ghost" id="histMoreBtn">Xem thêm 14 ngày nữa (còn '+(totalDays-limit)+' ngày)</button></div>'
      : '');
    if($('histMoreBtn')) $('histMoreBtn').onclick = function(){ state.histDays = limit + 14; renderHistory(); };

    // gắn lại sự kiện cho nút sửa/xoá/ảnh/yêu cầu
    Array.prototype.forEach.call(el.querySelectorAll('[data-edit]'), function(b){ b.onclick = function(){ startEdit(b.getAttribute('data-edit')); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-del]'),  function(b){ b.onclick = function(){ removeShift(b.getAttribute('data-del')); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-photo]'),function(b){ b.onclick = function(){ viewPhotos(b.getAttribute('data-photo'), b.getAttribute('data-ps')==='1', b.getAttribute('data-pe')==='1'); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-req]'),  function(b){ b.onclick = function(){ openReqForm(b.getAttribute('data-req')); }; });
  }

  // Kiểm tra 1 ngày có nằm trong kỳ không (dùng chung cho mọi tab).
  function dateInPeriod(dateStr, period, fromStr, toStr){
    if(period === 'all') return true;
    var now = new Date(); now.setHours(0,0,0,0);
    var d = new Date(dateStr + 'T00:00:00');
    if(period === 'today') return dateStr === now.toISOString().slice(0,10);
    if(period === 'week'){ var s = new Date(now); s.setDate(now.getDate() - ((now.getDay()+6)%7)); return d >= s; }
    if(period === 'month') return dateStr.slice(0,7) === now.toISOString().slice(0,7);
    if(period === 'custom'){
      var ok = true;
      if(fromStr) ok = ok && dateStr >= fromStr;
      if(toStr)   ok = ok && dateStr <= toStr;
      return ok;
    }
    return true;
  }
  function inPeriod(dateStr){
    return dateInPeriod(dateStr, $('filterPeriod').value, $('filterFrom').value, $('filterTo').value);
  }
  // Lọc bản ghi cho 1 tab bất kỳ theo kỳ + (tuỳ chọn) kênh.
  function recordsFor(period, fromStr, toStr, channel){
    return state.records.filter(function(r){
      return (!channel || r.channel===channel) && dateInPeriod(r.date, period, fromStr, toStr);
    });
  }
  function getFiltered(){
    var ch = $('filterChannel').value;
    var nm = $('filterName').value.trim().toLowerCase(), code = codeQuery_(nm);
    var byCode = code ? state.records.filter(function(r){ return shiftKey_(r.id).indexOf(code)===0; }) : [];
    if(byCode.length) return byCode.sort(function(a,b){ return (b.date+b.start).localeCompare(a.date+a.start); }); // tìm theo mã ca: bỏ qua lọc kỳ và kênh
    return state.records
      .filter(function(r){ return (!ch || r.channel===ch) && (!nm || r.name.toLowerCase().indexOf(nm)>=0) && inPeriod(r.date); })
      .sort(function(a,b){ return (b.date+b.start).localeCompare(a.date+a.start); });
  }

  // Phạm vi cấp KÊNH: lọc theo kỳ + kênh, BỎ QUA lọc theo tên (doanh số là của cả kênh).
  function getChannelScope(){
    var ch = $('filterChannel').value;
    return state.records.filter(function(r){ return !r.open && (!ch || r.channel===ch) && inPeriod(r.date); });
  }

  function toMin(t){ var p = String(t).split(':'); return (Number(p[0])||0)*60 + (Number(p[1])||0); }
  // Khoảng thời gian của ca theo phút; ca qua đêm (kết thúc < bắt đầu) thì +24h.
  function shiftInterval(r){ var s = toMin(r.start), e = toMin(r.end); if(e < s) e += 1440; return [s, e]; }

  // ── DOANH SỐ KÊNH (không tính trùng khi nhiều Host live chồng giờ) ──
  // Mỗi Host có GMV ca (cuối − đầu) trên khoảng giờ của mình => tốc độ GMV/phút.
  // Mỗi đoạn giờ do k Host cùng phủ: GMV đoạn = độ dài × trung bình tốc độ của k Host đó.
  // Cách này không phụ thuộc số tuyệt đối trên đồng hồ nên không sai khi đồng hồ về 0 (phiên live mới)
  // hoặc khi 2 Host chỉ trùng một phần khung giờ. Trợ live ghi cùng GMV chỉ để tính công, KHÔNG cộng vào doanh số.
  function hostRateSegments(shifts){
    var iv = [];
    shifts.forEach(function(r){
      if(String(r.position).toLowerCase().indexOf('host') < 0 || r.open || !r.end) return;
      var s = toMin(r.start), e = toMin(r.end); if(e < s) e += 1440;
      var d = e - s; if(d <= 0) return;
      var g = Math.max(0, (Number(r.gmvEnd)||0) - (Number(r.gmvStart)||0));
      iv.push({ s:s, e:e, rate:g/d });
    });
    var pts = {}; iv.forEach(function(x){ pts[x.s] = 1; pts[x.e] = 1; });
    var p = Object.keys(pts).map(Number).sort(function(a,b){ return a-b; });
    var segs = [], overlap = false;
    for(var i = 0; i < p.length - 1; i++){
      var a = p[i], b = p[i+1], sum = 0, k = 0;
      iv.forEach(function(x){ if(x.s <= a && x.e >= b){ sum += x.rate; k++; } });
      if(k){ segs.push({ a:a, b:b, rate:sum/k }); if(k > 1) overlap = true; }
    }
    return { segs:segs, overlap:overlap, hosts:iv.length };
  }
  function groupByChannelDay(rows){
    var groups = {};
    rows.forEach(function(r){ var k = r.channel + '|' + r.date; (groups[k] = groups[k] || []).push(r); });
    return groups;
  }
  function channelRevenueByDay(rows){
    var groups = groupByChannelDay(rows), out = [];
    Object.keys(groups).forEach(function(k){
      var h = hostRateSegments(groups[k]); if(!h.hosts) return;
      var rev = 0; h.segs.forEach(function(sg){ rev += (sg.b - sg.a) * sg.rate; });
      var p = k.split('|');
      out.push({ channel:p[0], date:p[1], revenue:Math.round(rev), sessions:h.hosts, overlap:h.overlap });
    });
    return out;
  }

  // ── CẢNH BÁO ĐỒNG HỒ GMV (hiển thị cho Lead/Admin/Owner) ──
  // Mỗi kênh chỉ chạy 1 phiên live; đồng hồ về 0 khi mở phiên mới (hợp lệ). Chỉ cảnh báo khi:
  //  1) 2 Host ra ca cách nhau ≤15 phút mà Host ra sau ghi số THẤP hơn;
  //  2) 2 Host vào ca cách nhau ≤15 phút mà Host vào sau ghi số THẤP hơn (số đầu ca > 0);
  //  3) Host vào ca ngay sau khi Host khác ra (≤30 phút) với số THẤP hơn số cuối của ca trước, nhưng không về 0
  //     (tụt từ 50% trở lên — tụt mạnh hơn coi là phiên live mới).
  function gmvTol(m){ return Math.max(500000, 0.03*m); }
  function fmtClock(m){ m = m % 1440; var h = Math.floor(m/60), mi = m % 60; return (h<10?'0':'')+h+':'+(mi<10?'0':'')+mi; }
  function computeGmvWarnings(records){
    var warns = {};
    function add(id, msg){ (warns[id] = warns[id] || []); if(warns[id].indexOf(msg) < 0) warns[id].push(msg); }
    var groups = groupByChannelDay(records.filter(function(r){ return String(r.position).toLowerCase().indexOf('host') >= 0; }));
    Object.keys(groups).forEach(function(k){
      var L = groups[k].map(function(r){
        var s = toMin(r.start), e = r.open || !r.end ? null : toMin(r.end);
        if(e !== null && e < s) e += 1440;
        return { r:r, s:s, e:e, gs:Number(r.gmvStart)||0, ge:Number(r.gmvEnd)||0 };
      });
      for(var i = 0; i < L.length; i++){
        for(var j = 0; j < L.length; j++){
          if(i === j) continue; var A = L[i], B = L[j];
          // 1) cùng giờ ra: B ra sau A (hoặc cùng phút) nhưng số thấp hơn
          if(A.e !== null && B.e !== null && B.e >= A.e && B.e - A.e <= 15 && A.ge > 0 && B.ge < A.ge - gmvTol(A.ge)){
            add(B.r.id, 'GMV cuối ca ('+fmtVND(B.ge)+'đ) thấp hơn '+A.r.name+' ('+fmtVND(A.ge)+'đ) dù ra ca sau/cùng giờ ('+fmtClock(A.e)+' → '+fmtClock(B.e)+'). Kiểm tra lại số đồng hồ cuối ca.');
            add(A.r.id, 'GMV cuối ca của '+B.r.name+' (ra '+fmtClock(B.e)+') ghi thấp hơn ca này ('+fmtVND(B.ge)+'đ so với '+fmtVND(A.ge)+'đ). Kiểm tra lại cả hai.');
          }
          // 2) cùng giờ vào: B vào sau A nhưng số đầu ca thấp hơn (cả hai > 0)
          if(B.s >= A.s && B.s - A.s <= 15 && A.gs > 0 && B.gs > 0 && B.gs < A.gs - gmvTol(A.gs)){
            add(B.r.id, 'GMV đầu ca ('+fmtVND(B.gs)+'đ) thấp hơn '+A.r.name+' ('+fmtVND(A.gs)+'đ) dù vào ca sau/cùng giờ ('+fmtClock(A.s)+' → '+fmtClock(B.s)+'). Kiểm tra lại số đồng hồ đầu ca.');
          }
          // 3) nối ca: B vào ngay sau khi A ra, số đầu ca thấp hơn số cuối ca trước nhưng không về 0
          if(A.e !== null && B.s >= A.e && B.s - A.e <= 30 && A.ge > 0 && B.gs > 0 && B.gs < A.ge - gmvTol(A.ge) && B.gs >= A.ge*0.5){
            add(B.r.id, 'GMV đầu ca ('+fmtVND(B.gs)+'đ) thấp hơn GMV cuối ca của '+A.r.name+' ('+fmtVND(A.ge)+'đ, ra lúc '+fmtClock(A.e)+'). Đồng hồ không về 0 nên không phải phiên live mới — kiểm tra lại.');
          }
        }
      }
    });
    return warns;
  }
  function getGmvWarnings(){
    if(!state._gmvWarn || state._gmvWarnVer !== state.recVer){
      try { state._gmvWarn = computeGmvWarnings(state.records || []); } catch(e){ state._gmvWarn = {}; }
      state._gmvWarnVer = state.recVer;
    }
    return state._gmvWarn;
  }

  // ── XEM THEO GIỜ (khi chọn 1 ngày) ───────────────────────────────
  // 8 khung 3 tiếng: 0-3, 3-6, 6-9, 9-12, 12-15, 15-18, 18-21, 21-24.
  var SLOT_SIZE = 3;                 // số giờ mỗi khung
  var SLOT_COUNT = 24 / SLOT_SIZE;   // = 8 khung

  // Doanh số theo khung giờ: rải đều GMV của từng đoạn giờ (đã loại phần Host trùng giờ) vào các khung 3 tiếng.
  function revenueBySlot(rows){
    var slots = []; for(var i=0;i<SLOT_COUNT;i++) slots.push(0);
    var groups = groupByChannelDay(rows);
    Object.keys(groups).forEach(function(k){
      hostRateSegments(groups[k]).segs.forEach(function(sg){
        for(var m = sg.a; m < sg.b; m++){
          var idx = Math.floor(Math.floor((m % 1440) / 60) / SLOT_SIZE);
          slots[idx] += sg.rate;
        }
      });
    });
    return slots; // mảng 8 phần tử = GMV mỗi khung
  }

  // Có đang xem đúng 1 ngày không? (Hôm nay, hoặc Khoảng tuỳ chọn với từ = đến)
  function ovIsSingleDay(){
    var p = $('ovPeriod') ? $('ovPeriod').value : '';
    if(p === 'today') return true;
    if(p === 'custom'){
      var f = $('ovFrom') ? $('ovFrom').value : '';
      var t = $('ovTo') ? $('ovTo').value : '';
      if(f && t && f === t) return true;
    }
    return false;
  }

  // Giờ live chính theo kênh+ngày = hợp các khoảng thời gian của Host (không cộng trùng giờ).
  function channelHoursByDay(rows){
    var groups = {};
    rows.forEach(function(r){
      if(String(r.position).toLowerCase().indexOf('host') < 0) return; // chỉ tính Host
      var k = r.channel + '|' + r.date;
      (groups[k] = groups[k] || []).push(shiftInterval(r));
    });
    var out = [];
    Object.keys(groups).forEach(function(k){
      var ivs = groups[k].sort(function(a,b){ return a[0]-b[0]; });
      var total = 0, cs = null, ce = null;
      ivs.forEach(function(iv){
        if(cs === null){ cs = iv[0]; ce = iv[1]; }
        else if(iv[0] <= ce){ ce = Math.max(ce, iv[1]); }
        else { total += (ce - cs); cs = iv[0]; ce = iv[1]; }
      });
      if(cs !== null) total += (ce - cs);
      var p = k.split('|');
      out.push({ channel:p[0], date:p[1], hours: total/60 });
    });
    return out;
  }

  // Gộp doanh số + giờ live chính về từng kênh (cho thẻ tổng & donut).
  function channelStats(){ return channelStatsFor(getChannelScope()); }
  function channelStatsFor(rows){
    var rev = channelRevenueByDay(rows), hrs = channelHoursByDay(rows);
    var byChan = {}, multiSession = false, totalRev = 0, totalHours = 0, days = {};
    rev.forEach(function(d){
      (byChan[d.channel] = byChan[d.channel] || {rev:0, hours:0}).rev += d.revenue;
      totalRev += d.revenue; days[d.channel+'|'+d.date] = 1;
      if(d.overlap) multiSession = true;
    });
    hrs.forEach(function(d){
      (byChan[d.channel] = byChan[d.channel] || {rev:0, hours:0}).hours += d.hours;
      totalHours += d.hours;
    });
    return { byChan:byChan, totalRev:totalRev, totalHours:totalHours, multiSession:multiSession, nChannels:Object.keys(byChan).length };
  }

  var ICONS = {
    shifts: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    hours:  '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    gmv:    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    chan:   '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6"/><rect x="13" y="7" width="3" height="10"/></svg>',
    live:   '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/></svg>'
  };

  function renderSummary(){
    var rows = getFiltered();
    var cs = channelStats();
    var liveChans = {};
    state.records.forEach(function(r){ if(r.open) liveChans[String(r.channel).trim()] = true; });
    var nLive = Object.keys(liveChans).length;
    var cards = [
      { ico:'live',   cls:'c-live',   val: nLive,                      lbl:'Kênh đang live' },
      { ico:'shifts', cls:'c-blue',   val: rows.length,                lbl:'Số ca chấm công' },
      { ico:'hours',  cls:'c-purple', val: fmtHours(cs.totalHours)+'h', lbl:'Giờ live chính' },
      { ico:'gmv',    cls:'c-mint',   val: fmtVND(cs.totalRev),         lbl:'Doanh số kênh (đ)' },
      { ico:'chan',   cls:'c-pink',   val: cs.nChannels,               lbl:'Số kênh hoạt động' }
    ];
    $('summary').innerHTML = cards.map(function(c){
      return '<div class="stat '+c.cls+'">'
        + '<div class="ico">'+ICONS[c.ico]+'</div>'
        + '<div class="val">'+c.val+'</div>'
        + '<div class="lbl">'+c.lbl+'</div></div>';
    }).join('');
  }

  function renderBreakdown(){
    var rows = getFiltered();
    if(!rows.length){ $('breakdown').innerHTML=''; return; }

    var palette = ['#e85fae','#9b6ef0','#45bce6','#f6c66b','#3bd1a6','#f48fb1'];

    // ----- Donut: DOANH SỐ theo kênh (số thật, không tính trùng giờ) -----
    var cs = channelStats();
    var ckeys = Object.keys(cs.byChan).sort(function(a,b){ return cs.byChan[b].rev - cs.byChan[a].rev; });
    var totalRev = cs.totalRev || 1;
    var stops = [], acc = 0;
    ckeys.forEach(function(k){
      var col = channelColor(k);
      var from = acc/totalRev*100, to = (acc + cs.byChan[k].rev)/totalRev*100;
      stops.push(col + ' ' + from.toFixed(2) + '% ' + to.toFixed(2) + '%');
      acc += cs.byChan[k].rev;
    });
    var legend = ckeys.map(function(k){
      return '<div class="lg-row"><span class="dot" style="background:'+channelColor(k)+'"></span>'
        + '<span class="lg-name">'+esc(k)+'</span>'
        + '<span class="lg-val">'+fmtVND(cs.byChan[k].rev)+'đ · '+fmtHours(cs.byChan[k].hours)+'h</span></div>';
    }).join('');
    var donut = ckeys.length
      ? '<div class="donut-wrap"><div class="donut" style="background:conic-gradient('+stops.join(',')+')"></div>'
        + '<div class="donut-legend">'+legend+'</div></div>'
      : '<div class="lg-row"><span class="lg-name" style="color:var(--text-faint)">Chưa có số liệu GMV.</span></div>';
    var note = cs.multiSession
      ? '<p style="font-size:11.5px;color:var(--text-faint);margin-top:12px">* Có ngày nhiều Host live chồng giờ — doanh số kênh đã loại phần trùng, mỗi khung giờ chỉ tính 1 lần.</p>'
      : '';

    // ----- Bars: HIỆU SUẤT nhân sự (GMV ghi nhận để tính thưởng) -----
    var byName = {};
    rows.forEach(function(r){
      (byName[r.name] = byName[r.name] || {h:0,g:0});
      byName[r.name].h += Number(r.hours)||0; byName[r.name].g += Number(r.gmv)||0;
    });
    var nkeys = Object.keys(byName).sort(function(a,b){ return byName[b].g - byName[a].g; });
    var maxG = Math.max.apply(null, nkeys.map(function(k){ return byName[k].g; }).concat([1]));
    var nameBars = nkeys.map(function(k, i){
      var col = palette[i % palette.length];
      var pct = (byName[k].g/maxG*100).toFixed(0);
      return '<div class="bd-row"><div class="bd-name"><span class="dot" style="background:'+col+'"></span>'+esc(k)+'</div>'
        + '<div class="bd-bar"><span style="width:'+pct+'%;background:'+col+'"></span></div>'
        + '<div class="bd-val">'+fmtVND(byName[k].g)+'đ · '+fmtHours(byName[k].h)+'h</div></div>';
    }).join('');

    $('breakdown').innerHTML =
      '<div class="bd-cols">'
      + '<div><h3>Doanh số theo kênh</h3>' + donut + note + '</div>'
      + '<div><h3>Hiệu suất nhân sự (thưởng)</h3>' + nameBars + '</div>'
      + '</div>';
  }

  function renderNameOptions(){
    var sel = $('f_nameSelect');
    var current = sel.value;
    var names = state.staff.slice();
    var html = '<option value="">— Chọn nhân sự —</option>';
    names.forEach(function(n){ html += '<option value="'+esc(n)+'">'+esc(n)+'</option>'; });
    html += '<option value="__new__">+ Nhân sự mới…</option>';
    sel.innerHTML = html;
    if(current && (current === '__new__' || names.indexOf(current) >= 0)) sel.value = current;
  }

  function renderStaffList(){
    var el = $('staffList');
    var full = state.staffFull || [];
    if($('staffCount')) $('staffCount').textContent = full.length ? full.length : '';
    if(!full.length){ el.innerHTML = '<span class="staff-empty">Chưa có nhân sự nào.</span>'; return; }
    var term = $('staffSearch') ? $('staffSearch').value.trim().toLowerCase() : '';
    var list = full.filter(function(x){
      if(!term) return true;
      return (x.name + ' ' + x.code).toLowerCase().indexOf(term) >= 0;
    });
    if(!list.length){ el.innerHTML = '<span class="staff-empty">Không tìm thấy nhân sự phù hợp.</span>'; return; }
    var canMerge = (AUTH.role === 'owner');
    var canEditCode = (AUTH.role === 'owner');
    el.innerHTML = list.map(function(x){
      return '<div class="staff-row">'
        + '<span class="staff-row-name">'+esc(x.name)+'</span>'
        + (canEditCode
            ? '<input type="text" class="staff-row-code" data-name="'+esc(x.name)+'" data-orig="'+esc(x.code||'')+'" value="'+esc(x.code||'')+'" placeholder="Mã NV" spellcheck="false">'
            : (x.code ? '<span class="staff-code">'+esc(x.code)+'</span>' : ''))
        + (canMerge ? '<button class="staff-row-merge" data-merge="'+esc(x.name)+'" title="Gộp vào tên khác">🔗</button>' : '')
        + '<button class="staff-row-del" data-staff="'+esc(x.name)+'" title="Xoá">✕</button>'
        + '</div>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('[data-staff]'), function(b){
      b.onclick = function(){ removeStaff(b.getAttribute('data-staff')); };
    });
    Array.prototype.forEach.call(el.querySelectorAll('[data-merge]'), function(b){
      b.onclick = function(){ mergeStaffUI(b.getAttribute('data-merge')); };
    });
    // Auto-save mã NV khi blur hoặc Enter
    Array.prototype.forEach.call(el.querySelectorAll('.staff-row-code'), function(inp){
      inp.onblur = function(){
        var newVal = inp.value.trim();
        var origVal = inp.getAttribute('data-orig') || '';
        if(newVal === origVal) return;
        saveStaffCode(inp.getAttribute('data-name'), newVal, origVal);
      };
      inp.onkeydown = function(e){ if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } };
    });
  }

  /* Lưu Mã NV; nếu trùng mã với NV khác, backend trả về duplicate → hiện dialog xử lý */
  function saveStaffCode(name, newCode, origCode){
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){
          toast((res && res.error) || 'Lưu mã thất bại.', true);
          loadStaff();
          return;
        }
        if(res.duplicate){
          // Backend chưa ghi mã — hiện dialog cho user chọn cách xử lý
          showMergeByCodeDialog(name, res.duplicate.otherName, newCode, origCode);
          return;
        }
        toast('✓ Đã cập nhật mã cho '+name);
        loadStaff();
      })
      .withFailureHandler(function(e){ onFailure(e); loadStaff(); })
      .updateStaffCode(AUTH.token, name, newCode);
  }

  /* Dialog xử lý trùng mã: 2 nhân sự dùng chung 1 mã — gộp hay giữ riêng? */
  function showMergeByCodeDialog(newName, existingName, code, origCode){
    var html = 'Mã <b>'+esc(code)+'</b> đã dùng cho <b>"'+esc(existingName)+'"</b>. Bạn muốn:'
      + '<div style="margin-top:12px; display:flex; flex-direction:column; gap:4px">'
      + '<label class="import-radio"><input type="radio" name="mergeChoice" value="merge_keep_existing" checked> <span>🔗 Gộp 2 vào 1 — giữ tên "<b>'+esc(existingName)+'</b>"</span></label>'
      + '<label class="import-radio"><input type="radio" name="mergeChoice" value="merge_keep_new"> <span>🔗 Gộp 2 vào 1 — giữ tên "<b>'+esc(newName)+'</b>"</span></label>'
      + '<label class="import-radio"><input type="radio" name="mergeChoice" value="different"> <span>❌ Không — đây là 2 người khác nhau, tôi sẽ đổi mã khác</span></label>'
      + '</div>';
    confirmDialog(html, function(){
      var sel = document.querySelector('input[name="mergeChoice"]:checked');
      var val = sel ? sel.value : '';
      if(val === 'different' || !val){
        toast('Đã huỷ cập nhật mã.');
        loadStaff();
        return;
      }
      var keepName = (val === 'merge_keep_existing') ? existingName : newName;
      var dropName = (val === 'merge_keep_existing') ? newName : existingName;
      overlay(true);
      google.script.run
        .withSuccessHandler(function(r){
          if(!r || !r.success){
            overlay(false);
            toast((r && r.error) || 'Gộp thất bại.', true);
            loadStaff();
            return;
          }
          // Nếu giữ tên mới (existing đã có mã bị xoá theo), gán lại mã cho tên giữ
          if(val === 'merge_keep_new'){
            google.script.run
              .withSuccessHandler(function(r2){
                overlay(false);
                if(!r2 || !r2.success){ toast('Đã gộp nhưng lưu mã thất bại.', true); loadStaff(); return; }
                var c = r.counts || {};
                toast('✓ Đã gộp "'+dropName+'" vào "'+keepName+'" (mã '+code+')');
                loadStaff(); loadShifts();
                if(typeof loadPayrollConfig === 'function') loadPayrollConfig();
              })
              .withFailureHandler(function(e){ overlay(false); onFailure(e); })
              .updateStaffCode(AUTH.token, keepName, code);
          } else {
            overlay(false);
            var c = r.counts || {};
            toast('✓ Đã gộp "'+dropName+'" vào "'+keepName+'"');
            loadStaff(); loadShifts();
            if(typeof loadPayrollConfig === 'function') loadPayrollConfig();
          }
        })
        .withFailureHandler(function(e){ overlay(false); onFailure(e); })
        .mergeStaff(AUTH.token, dropName, keepName);
    }, { title: '🔗 Trùng mã nhân viên', okText: 'Xác nhận', html: true });
  }

  /* GỘP NHÂN SỰ: khi ghi nhầm tên (VD "Nguyễn Minh Thư" thay vì "Nguyễn Thị Minh Thư"),
     Owner có thể gộp toàn bộ dữ liệu từ tên sai sang tên đúng bằng 1 click. */
  function mergeStaffUI(oldName){
    var others = (state.staffFull || []).filter(function(s){ return s.name !== oldName; })
      .sort(function(a,b){ return a.name.localeCompare(b.name,'vi'); });
    if(!others.length){ toast('Không có nhân sự khác để gộp vào.', true); return; }

    // Tận dụng fuzzy matching sẵn có để gợi ý tên đúng
    var suggestions = findSimilarStaff(oldName, others.map(function(s){ return s.name; }));
    var preselected = (suggestions.length && suggestions[0].score >= 85) ? suggestions[0].name : '';

    var opts = others.map(function(s){
      var sel = (s.name === preselected) ? ' selected' : '';
      var badge = '';
      var match = suggestions.filter(function(x){ return x.name === s.name; })[0];
      if(match){
        if(match.score >= 95) badge = ' — chỉ khác dấu';
        else if(match.score >= 80) badge = ' — rất giống';
        else if(match.score >= 60) badge = ' — có thể trùng';
      }
      return '<option value="'+esc(s.name)+'"'+sel+'>'+esc(s.name)+badge+'</option>';
    }).join('');

    var html = 'Gộp <b>"'+esc(oldName)+'"</b> vào tên đúng nào?'
      + '<div style="margin-top:12px"><select id="mergeTarget" style="width:100%; padding:10px 12px; border-radius:8px; border:1.5px solid var(--line); font-size:14px; background:var(--field); color:var(--text)">'
      + opts
      + '</select></div>'
      + '<div style="margin-top:12px; font-size:12.5px; color:var(--text-faint); line-height:1.5">'
      + 'Sẽ chuyển toàn bộ <b>ca live · đơn giá · mốc thưởng · điểm · account</b> từ "'+esc(oldName)+'" sang tên đích, sau đó xoá "'+esc(oldName)+'" khỏi danh sách.'
      + '</div>';

    confirmDialog(html, function(){
      var sel = document.getElementById('mergeTarget');
      var target = sel ? sel.value : '';
      if(!target){ toast('Không có tên đích được chọn.', true); return; }
      overlay(true);
      google.script.run
        .withSuccessHandler(function(res){
          overlay(false);
          if(authGate(res)) return;
          if(!res || !res.success){ toast((res && res.error) || 'Gộp thất bại.', true); return; }
          var c = res.counts || {};
          var parts = [];
          if(c.shifts) parts.push(c.shifts+' ca');
          if(c.hourly) parts.push('đơn giá');
          if(c.moc) parts.push(c.moc+' mốc');
          if(c.diem) parts.push(c.diem+' điểm');
          if(c.users) parts.push(c.users+' account');
          toast('✓ Đã gộp "'+oldName+'" vào "'+target+'"'+(parts.length?': '+parts.join(' · '):''));
          loadStaff();
          loadShifts();
          if(typeof loadPayrollConfig === 'function') loadPayrollConfig();
        })
        .withFailureHandler(function(e){ overlay(false); onFailure(e); })
        .mergeStaff(AUTH.token, oldName, target);
    }, { title: '🔗 Gộp nhân sự', okText: 'Gộp', html: true });
  }

  /* ----------------- Khác ----------------- */
  function updateDuration(){
    var s = $('f_start').value, e = $('f_end').value;
    var txt = fmtDur(calcHours(s, e));
    if(s && e && toMin(e) < toMin(s)) txt += '  ·  qua đêm (+1 ngày)';
    $('durationOut').textContent = txt;
  }
  function updateGmv(){
    var s = parseVND($('f_gmvStart').value), e = parseVND($('f_gmvEnd').value);
    var d = e - s;
    $('gmvOut').textContent = (d < 0 ? '−' : '') + fmtVND(Math.abs(d)) + 'đ';
    $('gmvOut').style.color = (d < 0) ? 'var(--accent)' : '';
  }
  function setBtnLoading(on){ $('saveBtn').classList.toggle('loading', !!on); $('saveBtn').disabled = !!on; }


  /* ===================== CẢNH BÁO CA LIVE ===================== */
  // Tab "Cảnh báo": (1) ca live dài hơn 6 tiếng, (2) ca Host trùng giờ.
  function absMinOf_(date, hhmm){
    var p = String(date).split('-');
    return Date.UTC(Number(p[0]), Number(p[1])-1, Number(p[2]))/60000 + toMin(hhmm);
  }
  function nowAbsMin_(){
    var d = new Date();
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())/60000 + d.getHours()*60 + d.getMinutes();
  }
  function shiftSpan_(r){
    var s = absMinOf_(r.date, r.start), e;
    if(r.open) e = nowAbsMin_();
    else { e = absMinOf_(r.date, r.end); if(e < s) e += 1440; }   // giờ ra = giờ vào => 0 phút (lỗi nhập liệu, lương tính 0 giờ)
    if(e < s) e = s;
    return [s, e];
  }
  function fmtDur_(min){ var h = Math.floor(min/60), m = Math.round(min%60); return h + 'h' + ('0'+m).slice(-2); }
  function fillAlChannel(){
    var sel = $('alChannel'); if(!sel) return;
    var cur = sel.value;
    var opts = '<option value="">Tất cả kênh</option>' +
      state.channels.map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('');
    if(sel.innerHTML !== opts){ sel.innerHTML = opts; if(state.channels.indexOf(cur)>=0) sel.value = cur; }
  }
  // Ô chọn kỳ: thêm danh sách từng tháng có dữ liệu (chọn nhanh "Tháng 11/2026"...)
  function fillAlPeriod(){
    var sel = $('alPeriod'); if(!sel) return;
    var months = {};
    (state.records || []).forEach(function(r){ if(r.date) months[String(r.date).slice(0,7)] = 1; });
    var list = Object.keys(months).sort().reverse();
    var opts = '<option value="all">Tất cả thời gian</option><option value="today">Hôm nay</option><option value="week">Tuần này</option><option value="month">Tháng này</option>' +
      list.map(function(m){ return '<option value="m:'+m+'">Tháng '+m.slice(5)+'/'+m.slice(0,4)+'</option>'; }).join('') +
      '<option value="custom">Khoảng tuỳ chọn…</option>';
    if(sel.getAttribute('data-sig') === opts) return;
    var cur = sel.value || 'month';
    sel.innerHTML = opts; sel.setAttribute('data-sig', opts);
    sel.value = cur; if(sel.value !== cur) sel.value = 'month';
  }
  function alInPeriod_(date, per, from, to){
    if(per.indexOf('m:') === 0) return String(date).slice(0,7) === per.slice(2);
    return dateInPeriod(date, per, from, to);
  }
  function computeAlerts_(){
    var ch = $('alChannel') ? $('alChannel').value : '';
    var per = $('alPeriod') ? $('alPeriod').value : 'month';
    var from = $('alFrom') ? $('alFrom').value : '', to = $('alTo') ? $('alTo').value : '';
    var minOv = Number($('alMinOverlap') ? $('alMinOverlap').value : 30) || 1;
    var all = (state.records || []).filter(function(r){ return r.date && r.start && (r.open || r.end); });
    var inScope = {};
    var scoped = all.filter(function(r){
      var ok = (!ch || r.channel === ch) && alInPeriod_(r.date, per, from, to);
      if(ok) inScope[r.id] = true;
      return ok;
    });
    // 1) Ca > 6 tiếng
    var long = [];
    scoped.forEach(function(r){
      var sp = shiftSpan_(r), dur = sp[1] - sp[0];
      if(dur > 360) long.push({ r: r, dur: dur });
    });
    long.sort(function(a,b){ return b.dur - a.dur; });
    // 2) Host trùng giờ (xét cả ca ngày liền kề để bắt ca qua đêm)
    var hosts = all.filter(function(r){ return /host/i.test(r.position); }).map(function(r){ var sp = shiftSpan_(r); return { r: r, s: sp[0], e: sp[1] }; });
    hosts = hosts.filter(function(h){ return h.e > h.s; });
    hosts.sort(function(a,b){ return a.s - b.s; });
    var dups = [];
    for(var i=0;i<hosts.length;i++){
      for(var j=i+1;j<hosts.length && hosts[j].s < hosts[i].e;j++){
        var A = hosts[i], B = hosts[j];
        if(!inScope[A.r.id] && !inScope[B.r.id]) continue;
        var ov = Math.min(A.e, B.e) - Math.max(A.s, B.s);
        if(ov < minOv) continue;
        var sameP = String(A.r.name).trim().toLowerCase() === String(B.r.name).trim().toLowerCase();
        var sameC = String(A.r.channel).trim().toLowerCase() === String(B.r.channel).trim().toLowerCase();
        if(!sameP && !sameC) continue;
        dups.push({ a: A.r, b: B.r, ov: ov, type: sameP ? 'person' : 'channel' });
      }
    }
    dups.sort(function(a,b){ return (b.a.date).localeCompare(a.a.date) || b.ov - a.ov; });
    // 3) Cảnh báo số GMV (đồng hồ lùi / nhập nghi sai) — dùng lại bộ luật đã có
    var gw = {}; try { gw = getGmvWarnings() || {}; } catch(e){}
    var gmv = [];
    scoped.forEach(function(r){ if(gw[r.id] && gw[r.id].length) gmv.push({ r: r, msgs: gw[r.id] }); });
    gmv.sort(function(a,b){ return (b.r.date + b.r.start).localeCompare(a.r.date + a.r.start); });
    long.forEach(function(x){ alKeyShift_('dai', x); }); gmv.forEach(function(x){ alKeyShift_('gmv', x); });
    dups.forEach(function(x){ var p = [x.a, x.b].sort(function(m,n){ return String(m.id) < String(n.id) ? -1 : 1; }); x.key = 'trung:'+p[0].id+'|'+p[1].id; x.sig = x.type+'~'+alSig_(p[0])+'~'+alSig_(p[1]); });
    return { long: long, dups: dups, gmv: gmv };
  }
  /* ----- Trạng thái xử lý + ghi chú của từng cảnh báo -----
   * Mỗi cảnh báo có khoá cố định (mã ca hoặc kênh + giờ) và dấu vết số liệu lúc đánh dấu.
   * Ca bị sửa sau khi đánh dấu thì dấu vết khác đi, cảnh báo tự mở lại để xem lần nữa. */
  function newALS_(){ return { rows:{}, base:{}, at:0, loading:false, err:false, draft:{}, busy:{}, next:{}, fail:{}, cur:null }; }
  var ALS = newALS_();
  function alSig_(r){ return [r.date, r.position, r.channel, r.start, r.open ? '' : r.end, r.gmvStart, r.open ? '' : r.gmvEnd].join('~'); }
  function alState_(x){
    var s = ALS.rows[x.key], note = x.key in ALS.draft ? ALS.draft[x.key] : s ? s.note : '';
    return { done:!!(s && s.done && s.sig === x.sig), stale:!!(s && s.done && s.sig !== x.sig), note:note, by:s ? s.by : '', at:s ? s.at : '', noteBy:s ? s.noteBy : '', noteAt:s ? s.noteAt : '' };
  }
  function alOpenN_(L){ return L.filter(function(x){ return !alState_(x).done; }).length; }
  /** Lọc theo ô trạng thái, mục chưa xử lý lên trước (giữ thứ tự cũ trong từng nhóm). */
  function alList_(L){
    var v = $('alStatus') ? $('alStatus').value : '', a = [], b = [];
    L.forEach(function(x){ (alState_(x).done ? b : a).push(x); });
    return v === 'open' ? a : v === 'done' ? b : a.concat(b);
  }
  function alWhen_(s){ return s ? s.slice(8,10)+'/'+s.slice(5,7)+' '+s.slice(11,16) : ''; }
  function alCanSave_(){ return AUTH.role === 'owner' || AUTH.role === 'lead'; }
  function alCellInner_(x){
    var s = alState_(x), ed = alCanSave_();
    var h = s.done
      ? '<div class="al-done"><span class="al-ok">✓ Đã xử lý</span>'+(ed ? '<button type="button" class="al-undo" data-alset="0">Mở lại</button>' : '')+'</div>'+(s.by ? '<div class="al-who">'+esc(s.by)+' · '+esc(alWhen_(s.at))+'</div>' : '')
      : (s.stale ? '<div class="al-stale">Số liệu ca đã đổi sau lần xử lý trước'+(s.by ? ' ('+esc(s.by)+', '+esc(alWhen_(s.at))+')' : '')+'. Cần xem lại.</div>' : '')
        + (ed ? '<button type="button" class="al-set" data-alset="1">Đánh dấu đã xử lý</button>' : '<span class="al-wait">Chưa xử lý</span>');
    if(ed) h += '<textarea class="al-note" rows="1" maxlength="500" placeholder="Ghi chú…" aria-label="Ghi chú xử lý cảnh báo">'+esc(s.note)+'</textarea>';
    else if(s.note) h += '<div class="al-note-ro">'+esc(s.note)+'</div>';
    return h+'<div class="al-save'+(ALS.fail[x.key] ? ' bad' : '')+'" aria-live="polite">'+alSaveTxt_(x.key, s)+'</div>';
  }
  function alSaveTxt_(key, s){
    if(ALS.fail[key]) return 'Chưa lưu được. <button type="button" class="al-undo" data-alretry="1">Thử lại</button>';
    if(ALS.busy[key]) return 'Đang lưu…';
    return s.note && s.noteBy && s.noteBy !== s.by ? 'Ghi chú: '+esc(s.noteBy)+' · '+esc(alWhen_(s.noteAt)) : '';
  }
  function alCell_(x){ return '<td class="al-st" data-alkey="'+esc(x.key)+'">'+alCellInner_(x)+'</td>'; }
  function alRowCls_(x){ return 'al-row'+(alState_(x).done ? ' al-off' : ''); }
  /** Các dòng của 1 bảng cảnh báo, hoặc câu báo trống theo bộ lọc trạng thái. */
  function alTable_(all, head, rowFn, none){
    var L = alList_(all);
    if(!all.length) return '<p class="hint">'+none+'</p>';
    if(!L.length) return '<p class="hint">'+($('alStatus').value === 'done' ? 'Chưa có mục nào được đánh dấu đã xử lý.' : 'Đã xử lý hết '+all.length+' mục. 👍')+'</p>';
    return '<div class="table-scroll al-scroll"><table class="al-table"><thead><tr>'+head+'<th class="al-st">Trạng thái</th></tr></thead><tbody>'+L.map(function(x){ return '<tr class="'+alRowCls_(x)+'">'+rowFn(x)+alCell_(x)+'</tr>'; }).join('')+'</tbody></table></div>';
  }
  function alFind_(key){ var c = ALS.cur; if(!c) return null; return [].concat(c.d.long, c.d.dups, c.d.gmv, c.T.issues, c.T.gaps, c.T.days).filter(function(x){ return x.key === key; })[0] || null; }
  function alGrow_(t){ t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight+2)+'px'; }
  function alCellEl_(key){ return Array.prototype.filter.call(document.querySelectorAll('#tab-alerts [data-alkey]'), function(e){ return e.getAttribute('data-alkey') === key; })[0]; }
  /** Vẽ lại mà không làm mất ô ghi chú đang gõ dở và vị trí cuộn của các bảng. */
  function alKeep_(fn){
    var a = document.activeElement, on = a && a.classList && a.classList.contains('al-note') ? { k:a.closest('[data-alkey]').getAttribute('data-alkey'), s:a.selectionStart, e:a.selectionEnd } : null;
    var ids = ['alTkList','alLong','alDup','alGmv'], tops = ids.map(function(i){ var b = $(i) && $(i).querySelector('.al-scroll'); return b ? b.scrollTop : 0; });
    if(on) ALS.draft[on.k] = a.value;
    fn();
    ids.forEach(function(i, n){ var b = $(i) && $(i).querySelector('.al-scroll'); if(b && tops[n]) b.scrollTop = tops[n]; });
    if(on){ var c = alCellEl_(on.k), t = c && c.querySelector('.al-note'); if(t){ t.focus({ preventScroll:true }); t.setSelectionRange(on.s, on.e); } }
  }
  /** Sau khi bấm: chỉ vẽ lại ô của dòng đó, dòng giữ nguyên chỗ để còn điền ghi chú. */
  function alPatch_(key, whole){
    var c = alCellEl_(key), x = alFind_(key); if(c && x){
      if(whole){
        var a = document.activeElement, btn = a && a.tagName === 'BUTTON' && c.contains(a);
        alKeep_(function(){ c.innerHTML = alCellInner_(x); var t = c.querySelector('.al-note'); if(t && t.value) alGrow_(t); c.parentNode.className = alRowCls_(x); });
        if(btn && c.querySelector('[data-alset]')) c.querySelector('[data-alset]').focus({ preventScroll:true });
      }
      else { var m = c.querySelector('.al-save'); if(m){ m.className = 'al-save'+(ALS.fail[key] ? ' bad' : ''); m.innerHTML = alSaveTxt_(key, alState_(x)); } }
    }
    alCounts_();
  }
  /** Số trên tab, các ô tổng và tiêu đề: chỉ đếm mục chưa xử lý. */
  function alCounts_(){
    var c = ALS.cur, badge = $('alertsTabBadge'); if(!c) return;
    var tk = [].concat(c.T.issues, c.T.gaps, c.T.days), L = [].concat(c.d.long, c.d.dups, c.d.gmv, tk), n = alOpenN_(L);
    if(badge){ if(n && ALS.at){ badge.textContent = n > 99 ? '99+' : n; badge.style.display=''; } else badge.style.display='none'; }
    if($('tab-alerts').style.display === 'none') return;
    var ty = function(t){ return c.d.dups.filter(function(x){ return x.type===t; }); };
    $('alSummary').innerHTML = [ ['Ca dài hơn 6 tiếng', c.d.long], ['Trùng Host cùng kênh', ty('channel')], ['Một người 2 ca chồng giờ', ty('person')], ['Ca nghi sai số GMV', c.d.gmv], ['Mục lệch với TikTok', tk]
    ].map(function(k){ var o = alOpenN_(k[1]), d = k[1].length - o; return '<div class="stat"><div class="val">'+o+'</div><div class="lbl">'+k[0]+'</div>'+(d ? '<div class="al-sub">Đã xử lý '+d+'/'+k[1].length+'</div>' : '')+'</div>'; }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#alTk [data-tkn]'), function(e){ e.innerHTML = tkCount_(tk.filter(function(x){ return x.ch === e.getAttribute('data-tkn'); })); });
    if($('alTkN')) $('alTkN').textContent = tkTitle_(tk);
  }
  function tkCount_(L){ var o = alOpenN_(L); return o ? '<span class="al-tag al-tag-ch">'+o+' mục</span>' : L.length ? '<span class="tk-ok">✓ Đã xử lý hết</span>' : '<span class="tk-ok">✓ Khớp</span>'; }
  function tkTitle_(L){ var o = alOpenN_(L), d = L.length - o; return o+' mục cần kiểm tra'+(d ? ' · '+d+' đã xử lý' : ''); }
  function alLoad_(){
    if(ALS.loading || !AUTH.token || Date.now() - ALS.at < 60000) return;
    var A = ALS, tk = AUTH.token; A.loading = true;
    var end = function(rows){
      if(A !== ALS || tk !== AUTH.token) return;
      A.loading = false; A.at = Date.now(); A.err = !rows;
      if(rows){ var R = {}, keep = Object.keys(A.busy).concat(Object.keys(A.fail)); rows.forEach(function(x){ R[x.key] = x; }); keep.forEach(function(k){ if(A.rows[k]) R[k] = A.rows[k]; else delete R[k]; }); A.rows = R; }
      renderAlerts();
    };
    google.script.run.withSuccessHandler(function(res){ end(res && res.success ? res.rows : null); }).withFailureHandler(function(){ end(null); }).getAlertStatus(AUTH.token);
  }
  /** Lưu 1 cảnh báo. done = null: chỉ lưu ghi chú, giữ nguyên trạng thái đang hiện. */
  function alSave_(key, done){
    var x = alFind_(key); if(!x || !alCanSave_()) return;
    var s = alState_(x), old = ALS.rows[key], want = { key:key, sig:x.sig, done:done == null ? s.done : done, note:s.note.trim() };
    if(!ALS.fail[key] && !ALS.busy[key] && want.done === s.done && want.note === (old ? old.note : '')){ delete ALS.draft[key]; return; }
    if(!ALS.busy[key] && !(key in ALS.base)) ALS.base[key] = old || null;
    var now = new Date(Date.now()+7*3600000).toISOString().replace('T',' ').slice(0,19), same = s.done && want.done;
    ALS.rows[key] = { key:key, done:want.done, note:want.note, sig:x.sig, by:want.done ? (same ? s.by : AUTH.username) : '', at:want.done ? (same ? s.at : now) : '', noteBy:AUTH.username, noteAt:now };
    delete ALS.draft[key]; delete ALS.fail[key];
    ALS.next[key] = want; if(!ALS.busy[key]) alSend_(key);
    alPatch_(key, done != null);
  }
  function alSend_(key){
    var A = ALS, w = A.next[key], tk = AUTH.token; delete A.next[key]; A.busy[key] = 1;
    var bad = function(msg){
      if(A !== ALS) return; delete A.busy[key]; delete A.next[key];
      var x = alFind_(key), mine = A.rows[key], b = A.base[key]; delete A.base[key];
      if(b) A.rows[key] = b; else delete A.rows[key];
      if(!(key in A.draft)) A.draft[key] = mine ? mine.note : w.note;
      A.fail[key] = { done:mine ? mine.done : w.done }; if(x) alPatch_(key, true); toast(msg || 'Chưa lưu được trạng thái cảnh báo. Kiểm tra mạng rồi bấm Thử lại.', true);
    };
    google.script.run.withSuccessHandler(function(res){
      if(A !== ALS || tk !== AUTH.token) return; if(authGate(res)) return;
      if(!res || !res.success){ bad(res && res.error); return; }
      if(A.next[key]){ A.base[key] = res.row; alSend_(key); return; }
      delete A.busy[key]; delete A.base[key]; if(res.row) A.rows[key] = res.row; else delete A.rows[key];
      alPatch_(key, false);
    }).withFailureHandler(function(){ bad(); }).saveAlertStatus(tk, w);
  }
  function bindAlerts_(){
    var box = $('tab-alerts'); if(!box) return; var keyOf = function(e){ var c = e.target.closest && e.target.closest('[data-alkey]'); return c ? c.getAttribute('data-alkey') : ''; };
    if($('alStatus')) $('alStatus').addEventListener('change', renderAlerts);
    box.addEventListener('click', function(e){
      var b = e.target.closest('[data-alset],[data-alretry]'), k = keyOf(e); if(!b || !k) return;
      if(b.hasAttribute('data-alretry')) alSave_(k, ALS.fail[k] ? ALS.fail[k].done : null); else alSave_(k, b.getAttribute('data-alset') === '1');
    });
    box.addEventListener('input', function(e){ if(!e.target.classList.contains('al-note')) return; ALS.draft[keyOf(e)] = e.target.value; alGrow_(e.target); });
    box.addEventListener('focusout', function(e){ if(e.target.classList.contains('al-note') && keyOf(e) in ALS.draft && !ALS.fail[keyOf(e)]) alSave_(keyOf(e), null); });
    box.addEventListener('keydown', function(e){ if(e.target.classList.contains('al-note') && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229){ e.preventDefault(); e.target.blur(); } }); // Enter: lưu, Shift+Enter: xuống dòng
  }
  /** Gắn khoá + dấu vết cho từng cảnh báo. */
  function alKeyShift_(t, x){ x.key = t+':'+x.r.id; x.sig = alSig_(x.r); }

  function alShiftCell_(r){
    return '<b>'+esc(r.name)+'</b> <span class="al-pos">'+esc(r.position)+'</span><br><span class="al-sub">'+esc(r.start)+'–'+(r.open ? 'đang live' : esc(r.end))+(r.channel ? ' · '+esc(r.channel) : '')+'</span> '+codeTag(r.id);
  }
  /* ===================== ĐỐI CHIẾU VỚI TIKTOK =====================
   * Số TikTok lấy từ API (Gooby Vietnam) hoặc file lịch sử live tải lên cho từng kênh. Phần tính nằm ở doichieu.js.
   * Máy chủ chưa có chức năng lưu (getLiveSessions) thì tạm giữ số trong trình duyệt của người tải (TK.local = true). */
  var TK = { data:{}, months:{}, local:null, loading:false, up:'', apiErr:'' };
  var TK_API = { 'gooby vietnam':1 };
  function tkIsApi_(c){ return !!TK_API[String(c).trim().toLowerCase()]; }
  function tkKey_(){ return 'eaz_tk_'+String(AUTH.username||'').toLowerCase(); }
  function tkMerge_(ch, sessions, range){
    var o = TK.data[ch] = TK.data[ch] || { s:{}, ranges:[] };
    (sessions||[]).forEach(function(q){ o.s[q.id] = q; });
    if(range) o.ranges = o.ranges.filter(function(x){ return !(x.from >= range.from && x.to <= range.to && (range.cut==null || (x.cut!=null && x.cut <= range.cut))); }).concat([range]);
  }
  function tkLoadLocal_(){ try{ var j = JSON.parse(localStorage.getItem(tkKey_())||'{}'); Object.keys(j).forEach(function(c){ tkMerge_(c, j[c].s.map(function(q){ return { id:q[0], s:q[1], e:q[2], g:q[3] }; })); TK.data[c].ranges = j[c].ranges; }); }catch(e){} }
  function tkSaveLocal_(){ try{ var j = {}; Object.keys(TK.data).forEach(function(c){ var o = TK.data[c]; j[c] = { s:Object.keys(o.s).map(function(k){ var q = o.s[k]; return [q.id,q.s,q.e,Math.round(q.g)]; }), ranges:o.ranges }; }); localStorage.setItem(tkKey_(), JSON.stringify(j)); }catch(e){} }
  /** Tháng đang xem ở tab Cảnh báo (kỳ "Hôm nay", "Tuần này" vẫn dùng số của tháng này). */
  function tkMonth_(){ var p = $('alPeriod').value; if(p.indexOf('m:')===0) return p.slice(2); if(p==='custom' && ($('alFrom').value||$('alTo').value)) return ($('alFrom').value||$('alTo').value).slice(0,7); return todayVN_().slice(0,7); }
  function tkEnsure_(m, cb){
    if(TK.months[m] || TK.loading || !AUTH.token || TK.local){ if(cb) cb(); return; }
    TK.loading = true; var tk = AUTH.token;
    var end = function(){ if(tk !== AUTH.token) return; TK.loading = false; TK.months[m] = 1; renderAlerts(); if(cb) cb(); };
    google.script.run.withSuccessHandler(function(res){
      if(tk !== AUTH.token) return;
      if(res && res.success){
        TK.local = false; TK.apiErr = res.apiError || '';
        (res.channels||[]).forEach(function(c){
          TK.data[c.channel] = TK.data[c.channel] || { s:{}, ranges:[] };
          c.sessions.forEach(function(q){ TK.data[c.channel].s[q[0]] = { id:q[0], s:q[1], e:q[2], g:q[3] }; });
          c.ranges.forEach(function(x){ tkMerge_(c.channel, [], x); });
        });
      } else if(TK.local === null){ TK.local = true; tkLoadLocal_(); }
      end();
    }).withFailureHandler(function(){ if(TK.local === null){ TK.local = true; tkLoadLocal_(); } end(); }).getLiveSessions(AUTH.token, m);
  }
  function tkChanRecs_(ch){ return (state.records||[]).filter(function(r){ return r.channel === ch; }); }
  function tkSessions_(ch){ var o = TK.data[ch]; return o ? Object.keys(o.s).map(function(k){ return o.s[k]; }) : []; }
  function tkCompute_(){
    var m = tkMonth_(), per = $('alPeriod').value, from = $('alFrom').value, to = $('alTo').value, only = $('alChannel').value, today = todayVN_();
    var inScope = function(d){ return String(d).slice(0,7) === m && (per==='all' || alInPeriod_(d, per, from, to)); };
    var rows = [], issues = [], gaps = [], days = [];
    state.channels.forEach(function(ch){
      if(only && ch !== only) return;
      var recs = tkChanRecs_(ch), inM = recs.filter(function(r){ return inScope(r.date); }); if(!inM.length) return;
      if(/shopee/i.test(ch)){ rows.push({ ch:ch, shopee:true }); return; }
      var o = TK.data[ch], row = { ch:ch, api:tkIsApi_(ch) };
      if(o && o.ranges.length){
        var miss = {}; inM.forEach(function(r){ if(r.date <= today && !DoiChieu.rangeOf(o.ranges, r.date).length) miss[r.date] = 1; });
        var R = DoiChieu.reconcile(recs, tkSessions_(ch), o.ranges, inScope);
        row.R = R; row.miss = Object.keys(miss).sort(); row.ranges = o.ranges.filter(function(x){ return x.from.slice(0,7) <= m && x.to.slice(0,7) >= m; });
        R.issues.forEach(function(x){ x.ch = ch; issues.push(x); }); R.gaps.forEach(function(x){ x.ch = ch; gaps.push(x); }); R.days.forEach(function(x){ x.ch = ch; days.push(x); });
        if(!row.ranges.length) row.R = null;
      }
      rows.push(row);
    });
    issues.sort(function(a,b){ return b.sev-a.sev || Math.abs(b.g-b.exp)-Math.abs(a.g-a.exp); });
    issues.forEach(function(x){ alKeyShift_('tk', x); });
    gaps.forEach(function(x){ x.key = 'trong:'+x.ch+':'+Math.round(x.s); x.sig = String(Math.round(x.e)); });
    days.forEach(function(x){ x.key = 'dot:'+x.ch+':'+Math.round(x.s); x.sig = String(Math.round(x.sys)); });
    return { m:m, rows:rows, issues:issues, gaps:gaps, days:days };
  }
  function tkEnd_(m){ return new Date(Date.UTC(+m.slice(0,4), +m.slice(5,7), 0)).toISOString().slice(0,10); }
  function tr_(n){ return (Math.round(n/1e5)/10).toLocaleString('vi-VN')+' tr'; }
  function tkSess_(ss){ return ss.length ? ss.slice(0,3).map(function(q){ return DoiChieu.clock(q.s)+'–'+DoiChieu.clock(q.e)+' ('+tr_(q.g)+')'; }).join(', ')+(ss.length>3?'…':'') : 'không có phiên nào'; }
  function tkMsg_(x){
    if(x.kind==='nolive') return '<b>Không có phiên live nào trong giờ ca này.</b> Kiểm tra ca bấm nhầm, sai ngày hoặc sai kênh.';
    if(x.kind==='over') return '<b>GMV cao hơn cả phiên live.</b> Các phiên trong giờ này chỉ có '+tr_(x.cap)+'.';
    if(x.kind==='high') return '<b>GMV cao bất thường</b>, gấp '+(x.exp>0?(x.g/x.exp).toLocaleString('vi-VN',{maximumFractionDigits:1}):'nhiều')+' lần mức TikTok ước cho ca. Hay gặp khi quên trừ GMV đầu ca.';
    if(x.kind==='low') return '<b>GMV thấp bất thường</b>, chỉ '+Math.round(x.g/x.exp*100)+'% mức TikTok ước cho ca. Hay gặp khi nhập thiếu số 0 hoặc bỏ trống GMV.';
    return '<b>Phần lớn ca không có live.</b> Chỉ live '+fmtDur_(x.cov)+' trong ca '+fmtDur_(x.dur)+'. Có thể live mở muộn, mất phiên hoặc quên check-out.';
  }
  function tkRender_(T){
    var box = $('alTk'); if(!box) return;
    $('alTkTitle').textContent = '🔎 Đối chiếu với số TikTok · tháng '+T.m.slice(5)+'/'+T.m.slice(0,4);
    var canUp = AUTH.role==='owner' || AUTH.role==='lead';
    $('alTkApi').textContent = TK.local ? 'Gooby Vietnam sẽ lấy số tự động từ API, hiện chưa nối nên tạm tải file như các kênh khác.' : 'Gooby Vietnam lấy số tự động từ API.';
    $('alTkMode').innerHTML = (TK.local ? 'Số TikTok bạn tải lên đang được giữ <b>trong trình duyệt này</b>, người khác chưa thấy.' : '') + (TK.apiErr ? ' <span class="tk-bad">Không lấy được số từ API: '+esc(TK.apiErr)+'</span>' : '');
    if(!T.rows.length){ box.innerHTML = '<p class="hint">Kỳ này chưa có ca live nào.</p>'; $('alTkList').innerHTML = ''; return; }
    var btn = function(ch, ghost){ return canUp ? '<button type="button" class="'+(ghost?'btn-ghost':'tk-up')+'" data-tkup="'+esc(ch)+'">'+(ghost?'Tải file mới':'⬆ Tải file live')+'</button>' : ''; };
    box.innerHTML = '<div class="table-scroll"><table class="tk-table"><thead><tr><th>Kênh</th><th>Số TikTok</th><th class="num">GMV chấm công</th><th class="num">GMV TikTok</th><th class="num">Lệch</th><th>Cần xem</th><th></th></tr></thead><tbody>'+T.rows.map(function(x){
      var name = '<td><span class="chan"><span class="dot" style="background:'+channelColor(x.ch)+'"></span>'+esc(x.ch)+'</span></td>';
      if(x.shopee) return '<tr>'+name+'<td colspan="6" class="al-sub">Kênh Shopee, chưa đối chiếu được bằng file TikTok.</td></tr>';
      if(!x.R) return '<tr>'+name+'<td colspan="5"><span class="tk-none">'+(TK.loading?'Đang tải…':x.api && TK.local?'Chưa nối API. Tạm thời tải file lên để đối chiếu.':x.api?'Chưa có số từ API.':'Chưa có file tháng này.')+'</span></td><td class="tk-act">'+(x.api && !TK.local ? '' : btn(x.ch))+'</td></tr>';
      var R = x.R, d = R.sys-R.tk, pc = R.tk ? d/R.tk*100 : 0, last = x.ranges[x.ranges.length-1], viaApi = last.src==='api';
      var src = (viaApi ? '<b>API</b>' : '<b>File</b>')+' '+x.ranges.map(function(g){ return fmtDate(g.from < T.m+'-01' ? T.m+'-01' : g.from)+'–'+fmtDate(g.to > T.m+'-31' ? tkEnd_(T.m) : g.to); }).filter(function(v,i,L){ return L.indexOf(v)===i; }).join(', ')
        + (last.by ? '<br><span class="al-sub">'+esc(last.by)+' tải '+esc(String(last.at||'').slice(8,10)+'/'+String(last.at||'').slice(5,7))+'</span>' : '')
        + (x.miss.length ? '<br><span class="tk-bad">Còn thiếu '+x.miss.length+' ngày: '+x.miss.slice(0,4).map(fmtDate).join(', ')+(x.miss.length>4?'…':'')+'</span>' : '')
        + (R.skipped ? '<br><span class="al-sub">'+R.skipped+' ca chưa đủ số để xét</span>' : '');
      return '<tr>'+name+'<td>'+src+'</td><td class="num">'+tr_(R.sys)+'</td><td class="num">'+tr_(R.tk)+'</td><td class="num'+(Math.abs(pc)>15?' tk-bad':'')+'">'+(d>0?'+':'')+(Math.round(pc*10)/10).toLocaleString('vi-VN')+'%</td><td><span data-tkn="'+esc(x.ch)+'">'+tkCount_([].concat(R.issues, R.gaps, R.days))+'</span><br><span class="al-sub">'+R.checked+' ca đã xét</span></td><td class="tk-act">'+(viaApi?'':btn(x.ch,true))+'</td></tr>';
    }).join('')+'</tbody></table></div>';
    var issueRow = function(x){ var r = x.r;
      return '<td>'+fmtDate(r.date)+'</td><td><b>'+esc(r.name)+'</b> <span class="al-pos">'+esc(r.position)+'</span><br>'+codeTag(r.id)+'</td><td>'+esc(x.ch)+'<br><span class="al-sub">'+esc(r.start)+'–'+esc(r.end)+nextDay_(r.date,r.start,r.end)+'</span></td><td class="num" data-l="GMV đã ghi"><b>'+tr_(x.g)+'</b></td><td class="num" data-l="TikTok ước">'+tr_(x.exp)+'</td><td class="tk-msg"><span class="tk-sev s'+x.sev+'">'+(x.sev===2?'Ưu tiên':'Cần xem')+'</span> '+tkMsg_(x)+'<br><span class="al-sub">Phiên TikTok: '+tkSess_(x.ss)+'</span></td>'; };
    var gapRow = function(x){ return '<td>'+fmtDate(x.day)+'</td><td class="al-sub">Không có ai</td><td>'+esc(x.ch)+'<br><span class="al-sub">'+DoiChieu.clock(x.s)+'–'+DoiChieu.clock(x.e)+'</span></td><td class="num al-nil">–</td><td class="num al-nil">–</td><td class="tk-msg"><span class="tk-sev s1">Cần xem</span> <b>Đang live mà không có Host nào chấm công</b> trong '+fmtDur_(x.e-x.s)+'. Có thể Host quên check-in, vào muộn hoặc chọn sai vị trí.</td>'; };
    var dayRow = function(x){ return '<td>'+fmtDate(x.day)+'</td><td class="al-sub">Cả đợt live</td><td>'+esc(x.ch)+'<br><span class="al-sub">'+DoiChieu.clock(x.s)+'–'+DoiChieu.clock(x.e)+(DoiChieu.isoOf(x.e)!==x.day?' ('+fmtDate(DoiChieu.isoOf(x.e))+')':'')+'</span></td><td class="num" data-l="GMV đã ghi"><b>'+tr_(x.sys)+'</b></td><td class="num" data-l="TikTok ước">'+tr_(x.tk)+'</td><td class="tk-msg"><span class="tk-sev s1">Cần xem</span> <b>Tổng GMV Host của đợt live lệch '+Math.round((x.sys-x.tk)/Math.max(1,x.tk)*100)+'%</b> nhưng chưa rõ ca nào sai.</td>'; };
    var all = [].concat(T.issues, T.gaps, T.days);
    $('alTkList').innerHTML = all.length ? '<h3 class="tk-h3" id="alTkN">'+tkTitle_(all)+'</h3>'+alTable_(all, '<th>Ngày</th><th>Nhân sự</th><th>Kênh, giờ</th><th class="num">GMV đã ghi</th><th class="num">TikTok ước</th><th>Vấn đề</th>', function(x){ return x.r ? issueRow(x) : x.key.indexOf('trong:') === 0 ? gapRow(x) : dayRow(x); }, '')+'<p class="hint">"TikTok ước" chia GMV của phiên theo số phút ca trùng với phiên, nên chỉ dùng để phát hiện ca sai rõ, không dùng thay số ghi của nhân viên.</p>'
      : (T.rows.some(function(x){ return x.R; }) ? '<p class="hint">Các ca đã có số TikTok đều khớp. 👍</p>' : '');
    Array.prototype.forEach.call(box.querySelectorAll('[data-tkup]'), function(b){ b.onclick = function(){ TK.up = b.getAttribute('data-tkup'); $('alTkFile').value = ''; $('alTkFile').click(); }; });
  }
  function tkFile_(file){
    var ch = TK.up; if(!file || !ch) return;
    if(typeof XLSX === 'undefined'){ toast('Thư viện Excel chưa tải xong. Tải lại trang rồi thử lại.', true); return; }
    var rd = new FileReader();
    rd.onerror = function(){ toast('Không đọc được file.', true); };
    rd.onload = function(){
      var P; try{ var wb = XLSX.read(new Uint8Array(rd.result), { type:'array' }); P = DoiChieu.parse(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header:1, raw:true }), file.name, nowVNAbs_()); }catch(e){ toast(e && /Room ID|phiên live/.test(e.message) ? e.message : 'Không đọc được file này. Cần file Excel lịch sử live tải từ TikTok.', true); return; }
      var rg = [{ from:P.from, to:P.to, cut:P.cut }], own = DoiChieu.fit(tkChanRecs_(ch), P.sessions, rg), best = { c:'', f:own };
      state.channels.forEach(function(c){ if(c===ch || /shopee/i.test(c)) return; var f = DoiChieu.fit(tkChanRecs_(c), P.sessions, rg); if(f > best.f) best = { c:c, f:f }; });
      var tot = P.sessions.reduce(function(s,q){ return s+q.g; }, 0);
      var msg = 'Dùng file này cho kênh '+ch+'?\n\n'+P.sessions.length+' phiên live, từ '+fmtDMY_(P.from)+' đến '+fmtDMY_(P.to)+'\nTổng GMV '+fmtVND(Math.round(tot))+'đ';
      if(best.c && best.f > 0.45 && best.f > own+0.15) msg += '\n\n⚠ File này khớp với giờ và GMV của kênh '+best.c+' hơn. Kiểm tra lại xem có tải nhầm kênh không.';
      else if(own < 0.4) msg += '\n\n⚠ Giờ live và GMV trong file ít khớp với ca chấm công của '+ch+'. Kiểm tra lại xem có đúng file của kênh này không.';
      if(P.cut != null) msg += '\n\nFile được tải lúc '+DoiChieu.clock(P.cut)+' ngày '+fmtDate(DoiChieu.isoOf(P.cut))+', khi ngày cuối chưa hết. Ca kết thúc sau giờ đó chưa được đối chiếu.';
      if(P.bad) msg += '\n\n'+P.bad+' dòng thiếu giờ nên bị bỏ qua.';
      confirmDialog(msg, function(){
        var range = { from:P.from, to:P.to, cut:P.cut, src:'file', by:AUTH.username, at:todayVN_(), n:P.sessions.length };
        var done = function(){ tkMerge_(ch, P.sessions, range); if(TK.local) tkSaveLocal_(); toast('Đã đối chiếu '+P.sessions.length+' phiên live của '+ch+'.'); renderAlerts(); };
        if(TK.local){ done(); return; }
        overlay(true);
        google.script.run.withSuccessHandler(function(res){ overlay(false); if(authGate(res)) return; if(!res || !res.success){ toast((res && res.error) || 'Lưu file thất bại.', true); return; } done(); })
          .withFailureHandler(onFailure).saveLiveSessions(AUTH.token, { channel:ch, from:P.from, to:P.to, cut:P.cut, sessions:P.sessions.map(function(q){ return [q.id, q.s, q.e, Math.round(q.g)]; }) });
      }, { okText:'Đối chiếu' });
    };
    rd.readAsArrayBuffer(file);
  }
  function nowVNAbs_(){ return Math.floor(Date.now()/60000)+420; }
  /** Nhắc khi chốt lương: kênh nào chưa đối chiếu đủ, còn bao nhiêu mục lệch. Chỉ dùng khi số TikTok lưu chung trên máy chủ. */
  function tkLockNote_(month){
    if(TK.local !== false || !TK.months[month]) return '';
    var keep = [$('alPeriod').value, $('alChannel').value], opt = 'm:'+month; fillAlPeriod(); $('alPeriod').value = opt; $('alChannel').value = '';
    var T = $('alPeriod').value === opt ? tkCompute_() : null; $('alPeriod').value = keep[0]; $('alChannel').value = keep[1]; if(!T) return '';
    var no = T.rows.filter(function(x){ return !x.shopee && (!x.R || x.miss.length); }).map(function(x){ return x.ch; }), n = alOpenN_([].concat(T.issues, T.gaps, T.days));
    return (no.length ? '⚠ Chưa đối chiếu đủ với TikTok: '+no.join(', ')+'.\n' : '')+(n ? '⚠ Còn '+n+' mục lệch với TikTok chưa xử lý ở tab Cảnh báo.\n' : '')+(no.length||n ? '\n' : '');
  }

  function renderAlerts(){
    var box = $('tab-alerts'); if(!box) return;
    fillAlChannel(); fillAlPeriod();
    var d = computeAlerts_();
    if(AUTH.username && ['owner','lead','admin'].indexOf(AUTH.role) >= 0){ alLoad_(); tkEnsure_(tkMonth_()); }
    var T = tkCompute_(); ALS.cur = { d:d, T:T };
    if(box.style.display === 'none'){ alCounts_(); return; }
    alKeep_(function(){ alDraw_(d, T); });
    alCounts_();
    Array.prototype.forEach.call(box.querySelectorAll('.al-note'), function(t){ if(t.value.length > 26 || t.value.indexOf('\n') >= 0) alGrow_(t); });
  }
  function alDraw_(d, T){
    $('alErr').style.display = ALS.err ? '' : 'none';
    tkRender_(T);
    var time = function(r){ return '<td>'+esc(r.start)+'–'+(r.open ? '<span class="badge-live">đang live</span>' : esc(r.end))+'</td>'; };
    $('alGmv').innerHTML = alTable_(d.gmv, '<th>Ngày</th><th>Nhân sự</th><th>Kênh</th><th>Giờ</th><th>GMV đầu → cuối</th><th>Nội dung cảnh báo</th>', function(x){
      var r = x.r;
      return '<td>'+fmtDate(r.date)+'</td><td><b>'+esc(r.name)+'</b> <span class="al-pos">'+esc(r.position)+'</span><br>'+codeTag(r.id)+'</td><td>'+esc(r.channel)+'</td>'+time(r)
        + '<td>'+fmtVND(r.gmvStart)+(r.open ? '' : ' → '+fmtVND(r.gmvEnd))+'</td>'
        + '<td class="al-msg">'+x.msgs.map(function(m){ return '<div>• '+esc(m)+'</div>'; }).join('')+'</td>';
    }, 'Không có ca nào nghi sai số GMV trong kỳ đã chọn. 👍');
    $('alLong').innerHTML = alTable_(d.long, '<th>Ngày</th><th>Nhân sự</th><th>Kênh</th><th>Vị trí</th><th>Giờ</th><th>Thời lượng</th>', function(x){
      var r = x.r;
      return '<td>'+fmtDate(r.date)+'</td><td><b>'+esc(r.name)+'</b><br>'+codeTag(r.id)+'</td><td>'+esc(r.channel)+'</td><td>'+esc(r.position)+'</td>'+time(r)
        + '<td><span class="al-dur">'+fmtDur_(x.dur)+'</span>'+(r.open ? ' <span class="al-sub">(chưa check-out)</span>' : '')+'</td>';
    }, 'Không có ca nào dài hơn 6 tiếng trong kỳ đã chọn. 👍');
    $('alDup').innerHTML = alTable_(d.dups, '<th>Ngày</th><th>Loại</th><th>Ca 1</th><th>Ca 2</th><th>Trùng</th>', function(x){
      return '<td>'+fmtDate(x.a.date)+(x.b.date !== x.a.date ? ' → '+fmtDate(x.b.date) : '')+'</td>'
        + '<td>'+(x.type==='channel' ? '<span class="al-tag al-tag-ch">Cùng kênh</span>' : '<span class="al-tag al-tag-p">Một người 2 ca</span>')+'</td>'
        + '<td>'+alShiftCell_(x.a)+'</td><td>'+alShiftCell_(x.b)+'</td><td><span class="al-dur">'+fmtDur_(x.ov)+'</span></td>';
    }, 'Không có ca Host nào trùng giờ trong kỳ đã chọn. 👍');
  }

  /* ===================== TỔNG QUAN ===================== */
  function fillOvChannel(){
    var sel = $('ovChannel'); if(!sel) return;
    var cur = sel.value;
    var opts = '<option value="">Tất cả kênh</option>' +
      state.channels.map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('');
    if(sel.innerHTML !== opts){ sel.innerHTML = opts; if(state.channels.indexOf(cur)>=0) sel.value = cur; }
  }
  function ovRows(){
    var ch = $('ovChannel') ? $('ovChannel').value : '';
    var dt = $('ovDayTypeFilter') ? $('ovDayTypeFilter').value : '';
    return recordsFor($('ovPeriod').value, $('ovFrom').value, $('ovTo').value, '').filter(function(r){
      if(r.open) return false;
      if(ch && String(r.channel).trim() !== ch) return false;
      if(dt){ var k = dayType(r.date); if((k && k.key ? k.key : 'normal') !== dt) return false; }
      return true;
    });
  }

  /** Chỉ vẽ lại Tổng quan khi dữ liệu ca live hoặc bộ lọc đã đổi kể từ lần vẽ trước (chuyển tab qua lại không tốn công tính lại). */
  function renderOverviewIfStale_(){
    var sig = [state.recVer||0, state.channels.length,
      $('ovPeriod') ? $('ovPeriod').value : '', $('ovFrom') ? $('ovFrom').value : '', $('ovTo') ? $('ovTo').value : '',
      $('ovChannel') ? $('ovChannel').value : '', $('ovDayTypeFilter') ? $('ovDayTypeFilter').value : ''].join('|');
    if(state.ovSig === sig && $('ovSummary') && $('ovSummary').innerHTML) return;
    renderOverview();
    state.ovSig = sig;
  }
  function renderOverview(){
    fillOvChannel();
    var rows = ovRows();
    var cs = channelStatsFor(rows);
    var nDays = {}; rows.forEach(function(r){ nDays[r.channel+'|'+r.date]=1; });
    var dayset = {}; rows.forEach(function(r){ dayset[r.date]=1; });
    var numDays = Object.keys(dayset).length || 1;
    var gmvPerHour = cs.totalHours ? cs.totalRev / cs.totalHours : 0;

    // KPI
    var cards = [
      { ico:'gmv',    cls:'c-mint',   val: fmtVND(cs.totalRev),                 lbl:'Doanh số kênh (đ)' },
      { ico:'hours',  cls:'c-purple', val: fmtHours(cs.totalHours)+'h',         lbl:'Giờ live chính' },
      { ico:'gmv',    cls:'c-pink',   val: fmtVND(Math.round(gmvPerHour)),      lbl:'GMV / giờ (đ)' },
      { ico:'shifts', cls:'c-blue',   val: fmtVND(Math.round(cs.totalRev/numDays)), lbl:'Doanh số TB/ngày (đ)' },
      { ico:'chan',   cls:'c-mint',   val: rows.length,                          lbl:'Số ca chấm công' }
    ];
    $('ovSummary').innerHTML = cards.map(function(c){
      return '<div class="stat '+c.cls+'"><div class="ico">'+ICONS[c.ico]+'</div><div class="val">'+c.val+'</div><div class="lbl">'+c.lbl+'</div></div>';
    }).join('');

    // Doanh số theo ngày (gộp mọi kênh) — HOẶC theo khung giờ nếu chỉ xem 1 ngày
    var trendEl = $('ovTrend');
    var trendTitle = $('ovTrendTitle');
    if(ovIsSingleDay()){
      // ── XEM THEO KHUNG GIỜ ──
      if(trendTitle) trendTitle.textContent = 'Doanh số theo khung giờ (trong ngày)';
      var slots = revenueBySlot(rows);
      var maxS = Math.max.apply(null, slots.concat([1]));
      var hasData = slots.some(function(v){ return v > 0; });
      if(!hasData){
        trendEl.innerHTML = '<div class="empty"><div class="big">🕐</div>Chưa có doanh số trong ngày này.</div>';
      } else {
        trendEl.innerHTML = '<div class="vbars">' + slots.map(function(v, i){
          var h = Math.max(3, Math.round(v/maxS*140));
          var from = i*SLOT_SIZE, to = from + SLOT_SIZE;
          var lbl = (from<10?'0'+from:from) + '-' + (to<10?'0'+to:to) + 'h';
          return '<div class="vbar-col">'
            + '<div class="vbar-val">'+(v>0?fmtShort(v):'')+'</div>'
            + '<div class="vbar-wrap"><div class="vbar" style="height:'+h+'px" title="'+fmtVND(Math.round(v))+'đ"></div></div>'
            + '<div class="vbar-lbl">'+lbl+'</div></div>';
        }).join('') + '</div>';
      }
    } else {
      // ── XEM THEO NGÀY (như cũ) ──
      if(trendTitle) trendTitle.textContent = 'Doanh số kênh theo ngày';
      var rev = channelRevenueByDay(rows);
      var byDate = {};
      rev.forEach(function(d){ byDate[d.date] = (byDate[d.date]||0) + d.revenue; });
      var dates = Object.keys(byDate).sort();
      if(!dates.length){
        trendEl.innerHTML = '<div class="empty"><div class="big">📊</div>Chưa có doanh số trong kỳ này.</div>';
      } else {
        var maxV = Math.max.apply(null, dates.map(function(d){ return byDate[d]; }).concat([1]));
        trendEl.innerHTML = '<div class="vbars">' + dates.map(function(d){
          var h = Math.max(3, Math.round(byDate[d]/maxV*140));
          var dd = d.split('-');
          return '<div class="vbar-col">'
            + '<div class="vbar-val">'+fmtShort(byDate[d])+'</div>'
            + '<div class="vbar-wrap"><div class="vbar" style="height:'+h+'px" title="'+fmtVND(byDate[d])+'đ"></div></div>'
            + '<div class="vbar-lbl">'+dd[2]+'/'+dd[1]+'</div></div>';
        }).join('') + '</div>';
      }
    }

    // Hiệu quả theo loại ngày Sale (Mega / Mini / Thường)
    var DT_ORDER = [['mega','Mega Sale'],['mini','Mini Sale'],['normal','Ngày thường']];
    var byDT = { mega:{n:0,h:0,g:0,days:{}}, mini:{n:0,h:0,g:0,days:{}}, normal:{n:0,h:0,g:0,days:{}} };
    rows.forEach(function(r){
      if(String(r.position).toLowerCase().indexOf('host') < 0) return; // chỉ Host = mỗi ca live 1 lần
      var dt = dayType(r.date); var k = (dt && dt.key) ? dt.key : 'normal';
      if(!byDT[k]) k = 'normal';
      byDT[k].n += 1; byDT[k].h += Number(r.hours)||0; byDT[k].g += Number(r.gmv)||0; byDT[k].days[r.date] = 1;
    });
    var dtRows = DT_ORDER.filter(function(x){ return byDT[x[0]].n > 0; });
    $('ovDayType').innerHTML = dtRows.length ? (
      '<div class="table-scroll"><table><thead><tr>'
      + '<th>Loại ngày</th><th>Số ngày</th><th>Số ca live</th><th>Giờ live</th><th>Tổng GMV</th><th>GMV/ngày</th><th>GMV/giờ</th>'
      + '</tr></thead><tbody>'
      + dtRows.map(function(x){
          var v = byDT[x[0]]; var nd = Object.keys(v.days).length || 1;
          var gph = v.h ? v.g/v.h : 0;
          return '<tr><td><span class="day-tag day-'+x[0]+'">'+x[1]+'</span></td>'
            + '<td class="num">'+nd+'</td>'
            + '<td class="num">'+v.n+'</td>'
            + '<td class="num">'+fmtHours(v.h)+'h</td>'
            + '<td class="num gmv">'+fmtVND(v.g)+'</td>'
            + '<td class="num">'+fmtVND(Math.round(v.g/nd))+'</td>'
            + '<td class="num">'+fmtVND(Math.round(gph))+'</td></tr>';
        }).join('')
      + '</tbody></table></div>'
      + '<p class="hint" style="margin-top:8px;">Mega Sale = ngày trùng tháng (1/1, 2/2…). Mini Sale = ngày 1, 15, 25. GMV tính theo ca Host (mỗi ca live 1 lần, không cộng trùng Trợ live).</p>'
    ) : '<div class="empty">Chưa có dữ liệu trong kỳ này.</div>';

    // Hiệu suất theo kênh
    var ckeys = Object.keys(cs.byChan).sort(function(a,b){ return cs.byChan[b].rev - cs.byChan[a].rev; });
    $('ovChannels').innerHTML = ckeys.length ? (
      '<div class="table-scroll"><table><thead><tr><th>Kênh</th><th>Doanh số</th><th>Giờ live</th><th>GMV/giờ</th></tr></thead><tbody>'
      + ckeys.map(function(k){
          var v = cs.byChan[k]; var gph = v.hours ? v.rev/v.hours : 0;
          return '<tr><td><span class="chan"><span class="dot" style="background:'+channelColor(k)+'"></span>'+esc(k)+'</span></td>'
            + '<td class="num gmv">'+fmtVND(v.rev)+'</td><td class="num">'+fmtHours(v.hours)+'h</td>'
            + '<td class="num">'+fmtVND(Math.round(gph))+'</td></tr>';
        }).join('')
      + '</tbody></table></div>') : '<div class="empty">Chưa có dữ liệu kênh.</div>';

    state.ovStaffRows = rows;
    renderOvStaff_();
  }

  /* ---------- Chi tiết nhân sự theo kênh và vị trí ----------
   * Mỗi dòng = 1 nhân sự × 1 kênh × 1 vị trí. Tách Host và Trợ live vì GMV cùng một ca được ghi cho cả hai, trộn lại thì GMV/h không có nghĩa. */
  var OVS = { pos:'', sort:'g', q:'' };
  function ovPos_(p){ return /host/i.test(p) ? 'host' : 'tro'; }
  function renderOvStaff_(){
    var el = $('ovStaff'); if(!el) return;
    var P = {}, q = normName(OVS.q||'');
    (state.ovStaffRows||[]).forEach(function(r){
      var pos = ovPos_(r.position); if(OVS.pos && pos !== OVS.pos) return;
      if(q && normName(r.name).indexOf(q) < 0) return;
      var p = P[r.name] = P[r.name] || { name:r.name, h:0, g:0, rows:{} }, k = r.channel+'|'+pos;
      var o = p.rows[k] = p.rows[k] || { ch:r.channel, pos:pos, h:0, g:0 };
      o.h += Number(r.hours)||0; o.g += Number(r.gmv)||0; p.h += Number(r.hours)||0; p.g += Number(r.gmv)||0;
    });
    var val = function(o){ return OVS.sort==='h' ? o.h : OVS.sort==='gph' ? (o.h ? o.g/o.h : 0) : o.g; }, by = function(a,b){ return val(b)-val(a) || b.g-a.g; };
    var L = Object.keys(P).map(function(n){ return P[n]; }).sort(by);
    Array.prototype.forEach.call(document.querySelectorAll('#ovStaffPos [data-pos]'), function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-pos') === OVS.pos); });
    if(!L.length){ el.innerHTML = '<div class="empty">'+((OVS.q||OVS.pos) ? 'Không có nhân sự nào khớp bộ lọc.' : 'Chưa có dữ liệu nhân sự.')+'</div>'; return; }
    var th = function(k, t){ var on = OVS.sort===k; return '<th'+(on?' aria-sort="descending"':'')+'><button type="button" class="ov-sort'+(on?' on':'')+'" data-ovsort="'+k+'" title="Sắp xếp theo '+t+', từ cao xuống">'+t+' <span aria-hidden="true">'+(on?'▼':'↕')+'</span></button></th>'; };
    var old = el.querySelector('.ov-staff-scroll'), top = old ? old.scrollTop : 0;
    el.innerHTML = '<div class="table-scroll ov-staff-scroll"><table><thead><tr><th>Nhân sự</th><th>Kênh</th><th>Vị trí</th>'+th('h','Giờ live')+th('g','GMV')+th('gph','GMV/h')+'<th>NMV-VAT</th></tr></thead><tbody>'
      + L.map(function(p){
          var rs = Object.keys(p.rows).map(function(k){ return p.rows[k]; }).sort(by);
          return rs.map(function(o, i){
            return '<tr'+(i===0?' class="ov-first"':'')+'>'
              + (i===0 ? '<td rowspan="'+rs.length+'" style="vertical-align:top"><div style="font-weight:600">'+esc(p.name)+'</div><div style="font-size:11.5px;color:var(--text-faint)">Tổng: '+fmtHours(p.h)+'h · '+fmtVND(p.g)+'đ</div></td>' : '')
              + '<td><span class="chan"><span class="dot" style="background:'+channelColor(o.ch)+'"></span>'+esc(o.ch)+'</span></td>'
              + '<td><span class="pill '+(o.pos==='host'?'host':'la')+'">'+(o.pos==='host'?'Host':'Trợ live')+'</span></td>'
              + '<td class="num">'+fmtHours(o.h)+'h</td><td class="num gmv">'+fmtVND(o.g)+'</td>'
              + '<td class="num">'+fmtVND(Math.round(o.h ? o.g/o.h : 0))+'</td><td class="num">'+fmtVND(Math.round(nmvVat(o.g)))+'</td></tr>';
          }).join('');
        }).join('') + '</tbody></table></div>';
    el.querySelector('.ov-staff-scroll').scrollTop = top;
    Array.prototype.forEach.call(el.querySelectorAll('[data-ovsort]'), function(b){ b.onclick = function(){ OVS.sort = b.getAttribute('data-ovsort'); renderOvStaff_(); var s = el.querySelector('.ov-staff-scroll'); if(s) s.scrollTop = 0; var nb = el.querySelector('[data-ovsort="'+OVS.sort+'"]'); if(nb) nb.focus({ preventScroll:true }); }; });
  }

  // NMV-VAT = (GMV / 1,08) × 70%
  function nmvVat(gmv){ return (Number(gmv)||0) / 1.08 * 0.7; }

  // Rút gọn số tiền cho nhãn cột (1,2tr / 950k)
  function fmtShort(n){
    n = Number(n)||0;
    if(n >= 1e9) return (n/1e9).toFixed(1).replace(/\.0$/,'')+'tỷ';
    if(n >= 1e6) return (n/1e6).toFixed(1).replace(/\.0$/,'')+'tr';
    if(n >= 1e3) return Math.round(n/1e3)+'k';
    return String(n);
  }

  /* ===================== BẢNG LƯƠNG (V2 - KPI) ===================== */
  function curMonthStr(){ var d=new Date(); return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2); }
  function fmtThousand(v){ var n = String(v==null?'':v).replace(/\D/g,''); return n.replace(/\B(?=(\d{3})+(?!\d))/g,'.'); }
  function unfmtNum(v){ return Number(String(v==null?'':v).replace(/\D/g,''))||0; }

  function loadPayroll(){
    if($('payMonth') && !$('payMonth').value) $('payMonth').value = curMonthStr();
    if($('fixedMonth') && !$('fixedMonth').value) $('fixedMonth').value = curMonthStr();
    var ed = PERM.salaryEditable;
    if($('payConfigTab')) $('payConfigTab').style.display = ed ? '' : 'none';
    if($('payFixedTab')) $('payFixedTab').style.display = (AUTH.role==='owner') ? '' : 'none';
    if($('payReturnWrap')) $('payReturnWrap').style.display = ed ? '' : 'none';
    if($('payCalcBtn')) $('payCalcBtn').style.display = ed ? '' : 'none';
    if($('payExportBtn')) $('payExportBtn').style.display = ed ? '' : 'none';
    setPayView('result');
    renderPayChannelFilterMenu();
    if(AUTH.role === 'owner') ensureProbationTab_();
    // TỐI ƯU: trước đây gọi TUẦN TỰ (cấu hình → lương tháng này → lương tháng trước = 3 lượt chờ nối tiếp).
    // Giờ cả 3 lượt gọi backend chạy SONG SONG — tổng thời gian chờ = lượt chậm nhất, không phải tổng cộng.
    if(ed){
      if(!state.staffFull || !state.staffFull.length) loadStaff();
      // Cấu hình lương ít đổi: chỉ tải lại khi chưa có hoặc đã quá 5 phút (các thao tác lưu cấu hình tự đặt lại)
      if(!state.payCfgAt || (Date.now() - state.payCfgAt) > 300000) loadPayrollConfig();
    }
    var month = $('payMonth') ? $('payMonth').value : '';
    var c = state.payCache;
    if(c && month && c.key === payCacheKey_(month)){
      applyPayCache_(c.d);                                   // hiện NGAY, không chặn màn hình
      if((Date.now() - c.at) > 20000) calcPayroll({silent:true}); // cũ hơn 20 giây -> làm mới ngầm
    } else {
      calcPayroll();
    }
  }

  /* ===================== LỌC KÊNH (đa lựa chọn) trong Bảng lương ===================== */
  // state.payChannelFilter: mảng tên kênh đang lọc; [] = không lọc (xem tất cả kênh trong phạm vi quyền).
  // Máy chủ luôn trả đủ mọi kênh (state.payFull, state.payPrevFull); lọc làm ngay trên trang nên không phải chờ tính lại.
  function payChannelFilterLabel(){
    var f = state.payChannelFilter||[];
    return !f.length ? 'Tất cả kênh' : f.length <= 2 ? f.join(', ') : f.length+' kênh';
  }
  /** Lọc bảng lương theo kênh, cùng quy tắc với filterPayrollList ở máy chủ: giữ dòng thuộc kênh được chọn (và khoản không gắn kênh), cộng lại từng cột. */
  function payFilterList_(list, chans){
    if(!chans || !chans.length) return list || [];
    var ok = {}; chans.forEach(function(c){ ok[String(c).toLowerCase()] = 1; });
    var pass = function(x){ return !x.channel || ok[String(x.channel).toLowerCase()]; };
    var sum = function(L, k){ return Math.round(L.reduce(function(s,x){ return s+(Number(x[k])||0); }, 0)); };
    var out = [];
    (list||[]).forEach(function(p){
      var lines = (p.lines||[]).filter(pass), ht = (p.hoTroItems||[]).filter(pass), lc = (p.luongCungItems||[]).filter(pass), tv = (p.probationItems||[]).filter(function(x){ return x.channel && pass(x); });
      if(!lines.length && !ht.length && !lc.length && !tv.length) return;
      var c = {}; for(var k in p) c[k] = p[k];
      c.lines = lines; c.hoTroItems = ht; c.luongCungItems = lc; c.probationItems = tv;
      c.hoursPay = sum(lines,'hoursPay'); c.bonus = sum(lines,'thuong'); c.hoTro = sum(ht,'amount'); c.luongCung = sum(lc,'amount'); c.probation = sum(tv,'amount');
      c.total = c.hoursPay+c.bonus+c.hoTro+c.luongCung+c.probation;
      out.push(c);
    });
    return out.sort(function(a,b){ return b.total-a.total; });
  }
  /** Tổng lương từng kênh trong tháng đang xem, hiện cạnh tên kênh trong ô lọc. */
  function payByChan_(){
    var o = {}, add = function(c, v){ c = String(c||'').toLowerCase(); if(c) o[c] = (o[c]||0)+(Number(v)||0); };
    (state.payFull||[]).forEach(function(p){
      (p.lines||[]).forEach(function(l){ add(l.channel, (Number(l.hoursPay)||0)+(Number(l.thuong)||0)); });
      [p.hoTroItems, p.luongCungItems, p.probationItems].forEach(function(L){ (L||[]).forEach(function(x){ add(x.channel, x.amount); }); });
    });
    return o;
  }
  function renderPayFiltered_(){
    state.payResult = payFilterList_(state.payFull, state.payChannelFilter);
    applyPrevSummary_(state.payPrevMonth, payFilterList_(state.payPrevFull, state.payChannelFilter));
    renderPayResult();
  }
  /** Đổi kênh lọc. Đang nhập dở điểm hoặc thưởng hỗ trợ thì hỏi lưu trước, vì vẽ lại bảng sẽ mất số chưa lưu. */
  function setPayFilter_(arr){
    var all = state.channels||[];
    arr = all.filter(function(c){ return arr.indexOf(c) >= 0; }); if(arr.length === all.length) arr = [];
    var go = function(){ state.payChannelFilter = arr; renderPayChannelFilterMenu(); renderPayFiltered_(); };
    if(!state.payDirty){ go(); return; }
    renderPayChannelFilterMenu();
    confirmDialog('Bạn có điểm hoặc thưởng hỗ trợ chưa lưu.\n\nLưu và tính lại lương trước khi đổi kênh lọc?', function(){ updateAndCalc(go); }, { okText:'Lưu rồi lọc' });
  }
  function renderPayChannelFilterMenu(){
    var btn = $('payChannelFilterBtn'), menu = $('payChannelFilterMenu');
    if(!btn || !menu) return;
    var f = state.payChannelFilter = state.payChannelFilter||[], tot = payByChan_(), on = {}; f.forEach(function(c){ on[c] = true; });
    btn.innerHTML = '<span class="cf-lbl">'+esc(payChannelFilterLabel())+'</span><span class="k-caret">▾</span>';
    btn.classList.toggle('on', f.length > 0);
    var list = (state.channels||[]).slice().sort(function(a,b){ return (tot[b.toLowerCase()]||0)-(tot[a.toLowerCase()]||0) || a.localeCompare(b,'vi'); });
    var top = menu.scrollTop;
    menu.innerHTML = '<button type="button" class="cf-row cf-all" role="menuitemcheckbox" aria-checked="'+(!f.length)+'" data-pcf-all><span class="cf-box"></span><span class="cf-name">Tất cả kênh</span></button>'
      + (list.map(function(c){ var v = tot[c.toLowerCase()]||0;
          return '<div class="cf-line'+(v?'':' cf-empty')+'"><button type="button" class="cf-row" role="menuitemcheckbox" aria-checked="'+(!!on[c])+'" data-pcf="'+esc(c)+'"><span class="cf-box"></span><span class="dot" style="background:'+channelColor(c)+'"></span><span class="cf-name">'+esc(c)+'</span><span class="cf-val">'+(v ? tr_(v) : '–')+'</span></button>'
            + '<button type="button" class="cf-only" data-pcf-only="'+esc(c)+'" title="Chỉ xem kênh '+esc(c)+'">Chỉ xem</button></div>'; }).join('') || '<div class="hint" style="padding:8px 10px;">Chưa có kênh nào.</div>');
    menu.scrollTop = top;
    menu.querySelector('[data-pcf-all]').onclick = function(){ setPayFilter_([]); };
    Array.prototype.forEach.call(menu.querySelectorAll('[data-pcf]'), function(b){ b.onclick = function(){ var c = b.getAttribute('data-pcf'), i = f.indexOf(c); setPayFilter_(i>=0 ? f.filter(function(x){ return x!==c; }) : f.concat([c])); var nb = menu.querySelector('[data-pcf="'+c.replace(/"/g,'\\"')+'"]'); if(nb) nb.focus({ preventScroll:true }); }; });
    Array.prototype.forEach.call(menu.querySelectorAll('[data-pcf-only]'), function(b){ b.onclick = function(){ setPayFilter_([b.getAttribute('data-pcf-only')]); }; });
  }

  function setPayView(v){
    Array.prototype.forEach.call(document.querySelectorAll('.pay-subtab'), function(b){ b.classList.toggle('active', b.getAttribute('data-payview')===v); });
    if($('payView-result')) $('payView-result').style.display = (v==='result') ? '' : 'none';
    if($('payView-fixed')) $('payView-fixed').style.display = (v==='fixed') ? '' : 'none';
    if($('payView-config')) $('payView-config').style.display = (v==='config') ? '' : 'none';
    if($('payView-probation')) $('payView-probation').style.display = (v==='probation') ? '' : 'none';
    if(v==='fixed' && AUTH.role==='owner') renderFixedSalaryMonth();
    if(v==='probation' && AUTH.role==='owner') renderProbationEditor();
    if(v==='config'){
      setCkPane(CK.pane);
      if(!state.payCfg || state.payCfg.month !== ckMonth_()) loadPayrollConfig(function(){ renderCfgKenh(true); });
      if(AUTH.role==='owner') renderHolidayList();
    }
  }

  /* ===================== NGÀY LỄ — NHÂN LƯƠNG GIỜ (tab Cấu hình, chỉ Owner) =====================
   * Mỗi dịp lễ nhập: Từ ngày – Đến ngày (bỏ trống = 1 ngày), Hệ số (VD 2, 3), Ghi chú.
   * Mọi ca live bắt đầu vào các ngày này sẽ được nhân LƯƠNG GIỜ theo hệ số (Host + Trợ live, mọi kênh). Thưởng KPI giữ nguyên. */
  var HOL_STYLE = 'padding:8px 10px;border-radius:8px;border:1.5px solid var(--line);background:var(--field);color:var(--text);box-sizing:border-box;';
  function ensureHolidayCard_(){
    if($('holidayCard')) return;
    var cfg = $('ckPane-le'); if(!cfg) return;
    cfg.insertAdjacentHTML('beforeend',
      '<div class="card" id="holidayCard" style="display:none">'
      + '<div class="card-head"><h2>🎉 Ngày lễ — nhân lương giờ</h2></div>'
      + '<p class="hint" style="margin:0 0 12px;">Mỗi dịp lễ nhập khoảng ngày + <b>hệ số</b> (VD 2 hoặc 3 — tuỳ từng dịp). Ca live <b>bắt đầu</b> vào các ngày này được nhân <b>lương giờ</b> theo hệ số (Host và Trợ live, mọi kênh); thưởng KPI giữ nguyên. Ca qua đêm tính theo ngày bắt đầu ca. Tháng đã chốt cần Mở chốt mới đổi được.</p>'
      + '<div id="holRows"></div>'
      + '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">'
        + '<button class="btn-mini" id="holAddBtn" type="button">+ Thêm ngày lễ</button>'
        + '<button class="btn" id="holSaveBtn" style="width:auto;padding:10px 18px">💾 Lưu ngày lễ</button>'
      + '</div></div>');
    $('holAddBtn').addEventListener('click', function(){
      $('holRows').insertAdjacentHTML('beforeend', holRowHTML({}));
      bindHolRows_();
    });
    $('holSaveBtn').addEventListener('click', saveHolidaysUI);
  }
  function holRowHTML(r){
    r = r || {};
    return '<div class="hol-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px">'
      + '<div style="flex:1 1 140px"><label style="display:block;font-size:11.5px;color:var(--text-faint);margin-bottom:3px">Từ ngày</label><input type="date" class="hol-from" value="'+esc(r.from||'')+'" style="width:100%;'+HOL_STYLE+'"></div>'
      + '<div style="flex:1 1 140px"><label style="display:block;font-size:11.5px;color:var(--text-faint);margin-bottom:3px">Đến ngày (nếu nhiều ngày)</label><input type="date" class="hol-to" value="'+esc(r.to&&r.to!==r.from?r.to:'')+'" style="width:100%;'+HOL_STYLE+'"></div>'
      + '<div style="flex:0 1 100px"><label style="display:block;font-size:11.5px;color:var(--text-faint);margin-bottom:3px">Hệ số</label><input type="number" class="hol-mult" min="0.1" max="10" step="0.1" value="'+(r.mult||'')+'" placeholder="VD 3" style="width:100%;'+HOL_STYLE+'"></div>'
      + '<div style="flex:2 1 180px"><label style="display:block;font-size:11.5px;color:var(--text-faint);margin-bottom:3px">Ghi chú</label><input type="text" class="hol-note" value="'+esc(r.note||'')+'" placeholder="VD: Quốc khánh 2/9" style="width:100%;'+HOL_STYLE+'"></div>'
      + '<button class="btn-mini hol-del" type="button" style="color:var(--pink)">✕</button>'
      + '</div>';
  }
  function bindHolRows_(){
    var el = $('holRows'); if(!el) return;
    Array.prototype.forEach.call(el.querySelectorAll('.hol-del'), function(b){
      b.onclick = function(){ var row = b.closest('.hol-row'); if(row) row.remove(); };
    });
  }
  function holAddDays_(s, n){
    var p = s.split('-'); var d = new Date(Number(p[0]), Number(p[1])-1, Number(p[2]) + n);
    return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  }
  function renderHolidayList(){
    if(AUTH.role !== 'owner') return;
    ensureHolidayCard_();
    var card = $('holidayCard'); if(!card) return;
    card.style.display = '';
    google.script.run.withSuccessHandler(function(res){
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Không tải được ngày lễ.', true); return; }
      // Gộp các ngày liên tiếp cùng hệ số + cùng ghi chú thành 1 dòng khoảng ngày
      var groups = [];
      (res.data||[]).forEach(function(h){
        var last = groups[groups.length-1];
        if(last && last.mult === h.mult && last.note === h.note && holAddDays_(last.to, 1) === h.date){ last.to = h.date; }
        else groups.push({ from:h.date, to:h.date, mult:h.mult, note:h.note });
      });
      if(!groups.length) groups = [{}];
      $('holRows').innerHTML = groups.map(holRowHTML).join('');
      bindHolRows_();
    }).withFailureHandler(onFailure).getHolidays(AUTH.token);
  }
  function saveHolidaysUI(){
    var items = [], bad = '';
    Array.prototype.forEach.call($('holRows').querySelectorAll('.hol-row'), function(row){
      var from = row.querySelector('.hol-from').value;
      var to = row.querySelector('.hol-to').value || from;
      var mult = Number(row.querySelector('.hol-mult').value);
      var note = row.querySelector('.hol-note').value.trim();
      if(!from && !mult && !note) return; // dòng trống
      if(!from){ bad = 'Có dòng chưa chọn "Từ ngày".'; return; }
      if(!(mult > 0)){ bad = 'Ngày '+from+': chưa nhập hệ số.'; return; }
      if(to < from){ bad = 'Ngày '+from+': "Đến ngày" phải sau "Từ ngày".'; return; }
      var d = from, guard = 0;
      while(d <= to && guard < 31){ items.push({ date:d, mult:mult, note:note }); d = holAddDays_(d, 1); guard++; }
    });
    if(bad){ toast(bad, true); return; }
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false);
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Lưu thất bại.', true); return; }
      invalidatePayCache();
      toast('Đã lưu ngày lễ ('+res.saved+' ngày).');
      renderHolidayList();
      if($('payMonth') && $('payMonth').value) calcPayroll();
    }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).saveHolidays(AUTH.token, items);
  }

  /* ===================== NHÂN SỰ THỬ VIỆC (nhập tay, không chấm công) =====================
   * Tab con "Thử việc" trong Bảng lương (chỉ Owner). Mỗi dòng: Tên · Kênh (tuỳ chọn) · Số tiền · Ghi chú.
   * Lưu theo THÁNG; kết quả tự cộng vào Tổng quỹ lương và xuất Excel (gộp ở cột Lương cứng, ghi chú "Thử việc").
   * Tab + khung nhập được tạo động bằng JS (không cần sửa Index.html). */
  function ensureProbationTab_(){
    if($('payProbationTab')) return;
    var nav = document.querySelector('.pay-subnav');
    var fixedView = $('payView-fixed');
    if(!nav || !fixedView) return;
    nav.insertAdjacentHTML('beforeend', '<button class="pay-subtab" data-payview="probation" id="payProbationTab">Thử việc</button>');
    $('payProbationTab').addEventListener('click', function(){ setPayView('probation'); });
    fixedView.insertAdjacentHTML('afterend',
      '<div id="payView-probation" style="display:none;">'
      + '<div class="card">'
        + '<div class="pay-bar">'
          + '<div class="field" style="margin:0;"><label>Tháng</label><input type="month" id="probMonth"></div>'
          + '<button class="btn" id="probSaveBtn" style="align-self:flex-end; width:auto; padding:11px 18px;">💾 Lưu lương thử việc</button>'
        + '</div>'
        + '<p class="hint" style="margin:10px 0 0;">Dành cho nhân sự <b>thử việc / làm ngắn hạn, không chấm công</b>. Nhập tên, kênh làm việc, số tiền — hệ thống cộng thẳng vào lương tháng và vào Tổng quỹ lương. Mỗi tháng nhập riêng; bấm Lưu là thay thế toàn bộ các dòng của tháng đó. Tháng đã chốt cần Mở chốt trước.</p>'
      + '</div>'
      + '<div class="card" id="probCard" style="margin-top:14px;">'
        + '<div id="probRows"></div>'
        + '<div style="display:flex; gap:8px; margin-top:8px; align-items:center; flex-wrap:wrap;">'
          + '<button class="btn-mini" id="probAddRowBtn" type="button">+ Thêm dòng</button>'
          + '<span class="kdim" id="probTotal"></span>'
        + '</div>'
      + '</div>'
      + '</div>');
    $('probSaveBtn').addEventListener('click', saveProbationUI);
    $('probAddRowBtn').addEventListener('click', function(){
      $('probRows').insertAdjacentHTML('beforeend', probRowHTML({}));
      bindProbRows_();
    });
    $('probMonth').addEventListener('change', renderProbationEditor);
  }
  var PROB_INPUT_STYLE = 'padding:8px 10px;border-radius:8px;border:1.5px solid var(--line);background:var(--field);color:var(--text);box-sizing:border-box;';
  function probRowHTML(r){
    r = r || {};
    var chanOpts = '<option value="">— Kênh (tuỳ chọn) —</option>' + (state.channels||[]).map(function(c){
      return '<option value="'+esc(c)+'"'+(c===r.channel?' selected':'')+'>'+esc(c)+'</option>';
    }).join('');
    return '<div class="prob-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px">'
      + '<input type="text" class="prob-name" value="'+esc(r.name||'')+'" placeholder="Tên nhân sự thử việc" style="flex:1 1 170px;'+PROB_INPUT_STYLE+'">'
      + '<select class="prob-chan" style="flex:1 1 150px;'+PROB_INPUT_STYLE+'">'+chanOpts+'</select>'
      + '<input type="text" inputmode="numeric" class="numfmt prob-amount" value="'+(r.amount?fmtThousand(r.amount):'')+'" placeholder="Số tiền" style="flex:1 1 120px;'+PROB_INPUT_STYLE+'">'
      + '<input type="text" class="prob-note" value="'+esc(r.note||'')+'" placeholder="Ghi chú (VD: 10 ngày thử việc)" style="flex:1 1 200px;'+PROB_INPUT_STYLE+'">'
      + '<button class="btn-mini prob-del" type="button" style="color:var(--pink)">✕</button>'
      + '</div>';
  }
  function bindProbRows_(){
    var el = $('probRows'); if(!el) return;
    Array.prototype.forEach.call(el.querySelectorAll('.prob-del'), function(b){
      b.onclick = function(){ var row = b.closest('.prob-row'); if(row){ row.remove(); updateProbTotal_(); } };
    });
    Array.prototype.forEach.call(el.querySelectorAll('.prob-amount'), function(inp){
      inp.oninput = updateProbTotal_;
    });
    updateProbTotal_();
  }
  function updateProbTotal_(){
    var el = $('probRows'), t = $('probTotal'); if(!el || !t) return;
    var sum = 0;
    Array.prototype.forEach.call(el.querySelectorAll('.prob-amount'), function(i){ sum += unfmtNum(i.value); });
    t.textContent = 'Tổng thử việc tháng này: ' + fmtVND(sum) + 'đ';
  }
  function renderProbationEditor(){
    if(AUTH.role !== 'owner') return;
    ensureProbationTab_();
    var mEl = $('probMonth'); if(!mEl) return;
    if(!mEl.value) mEl.value = ($('payMonth') && $('payMonth').value) || curMonthStr();
    var month = mEl.value;
    google.script.run.withSuccessHandler(function(res){
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Không tải được lương thử việc.', true); return; }
      var rows = (res.data && res.data.length) ? res.data : [{}];
      $('probRows').innerHTML = rows.map(probRowHTML).join('');
      bindProbRows_();
    }).withFailureHandler(onFailure).getProbationByMonth(AUTH.token, month);
  }
  function saveProbationUI(){
    var month = $('probMonth') ? $('probMonth').value : ''; if(!month) return;
    var items = Array.prototype.slice.call($('probRows').querySelectorAll('.prob-row')).map(function(row){
      return {
        name: row.querySelector('.prob-name').value.trim(),
        channel: row.querySelector('.prob-chan').value,
        amount: unfmtNum(row.querySelector('.prob-amount').value),
        note: row.querySelector('.prob-note').value.trim()
      };
    });
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false);
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Lưu thất bại.', true); return; }
      invalidatePayCache();
      toast('Đã lưu lương thử việc tháng '+month+' ('+res.saved+' dòng).');
      renderProbationEditor();
      if($('payMonth') && $('payMonth').value === month) calcPayroll();
    }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).saveProbationBatch(AUTH.token, month, items);
  }

  /** Tải cấu hình thưởng của tháng đang chọn trong mục Cấu hình. */
  function loadPayrollConfig(then){
    var month = ckMonth_();
    google.script.run.withSuccessHandler(function(res){
      if(authGate(res)) return;
      if(!res||!res.success){ toast((res&&res.error)||'Không đọc được cấu hình lương.', true); if(then) then(); return; }
      // FIX: Lưu scopeNames + scopeChannels để Lead filter đúng nhân sự / kênh trong phạm vi mình
      if(month !== ckMonth_()){ if(then) then(); return; } // đã đổi sang tháng khác trong lúc chờ
      state.payCfg = { month:month, locked:!!res.locked, chung:res.chung||{}, hourly:res.hourly||[], moc:res.moc||[], ranks:res.ranks||[], slots:res.slots||[], nv:res.nv||[], scopeNames:res.scopeNames||null, scopeChannels:res.scopeChannels||null };
      state.payCfgAt = Date.now();
      renderCfgKenh(); renderCfgChung(); renderCkWarn();
      if(then) then();
    }).withFailureHandler(function(e){ toast('Lỗi cấu hình lương: '+((e&&e.message)||e), true); if(then) then(); }).getPayrollConfig(AUTH.token, month);
  }

  /** TỐI ƯU: tính lương tháng hiện tại + lấy tổng hợp tháng trước (để so sánh) SONG SONG —
   *  trước đây tháng trước chỉ được gọi SAU KHI tháng này xong (2 lượt chờ nối tiếp), giờ đồng thời. */
  /** Gộp state.payResultPrevMap + state.payPrevSummary từ dữ liệu tháng trước (dùng chung cho cả
   *  calcPayroll và fetchPrevMonthSummary, tránh lặp code tính tổng). */
  function applyPrevSummary_(prevMonth, prevData){
    prevData = prevData || [];
    state.payPrevMonth = prevMonth;
    state.payResultPrevMap = {};
    prevData.forEach(function(p){ state.payResultPrevMap[String(p.name).toLowerCase()] = Number(p.total)||0; });
    state.payPrevSummary = prevMonth ? {
      month: prevMonth,
      names: prevData.map(function(p){ return p.name; }),
      count: prevData.length,
      hoursPay: prevData.reduce(function(s,p){ return s+(Number(p.hoursPay)||0); }, 0),
      bonus: prevData.reduce(function(s,p){ return s+(Number(p.bonus)||0); }, 0),
      hoTro: prevData.reduce(function(s,p){ return s+(Number(p.hoTro)||0); }, 0),
      luongCung: prevData.reduce(function(s,p){ return s+(Number(p.luongCung)||0); }, 0),
      probation: prevData.reduce(function(s,p){ return s+(Number(p.probation)||0); }, 0),
      total: prevData.reduce(function(s,p){ return s+(Number(p.total)||0); }, 0)
    } : null;
  }

  /** TỐI ƯU: tính lương tháng này + lấy tổng hợp tháng trước trong 1 LƯỢT GỌI backend duy nhất
   *  (computePayrollWithPrev — chỉ đọc CaLive 1 lần thay vì 2), thay vì 2 lượt gọi song song trước đây. */
  /* ---------- LƯU TẠM BẢNG LƯƠNG (stale-while-revalidate) ----------
   * Chuyển tab qua lại không còn gọi lại server + chặn màn hình: hiện NGAY kết quả đã có, rồi tự làm mới ngầm
   * nếu đã cũ (>20 giây). Mọi thao tác ghi dữ liệu gọi invalidatePayCache() để lần sau tính lại đúng. */
  function payCacheKey_(month){ return month + '|' + AUTH.role; }
  function invalidatePayCache(){ state.payCache = null; state.payCacheVer = (state.payCacheVer||0) + 1; state.payCfgAt = 0; state.cfgBy = {}; }
  function savePayCache_(month){
    state.payCache = { key: payCacheKey_(month), at: Date.now(), d: {
      data: state.payFull, locked: state.payLocked, lockInfo: state.payLockInfo,
      returnRate: $('payReturn') ? Number($('payReturn').value) : 0,
      prevMonth: state.payPrevMonth, prevData: state.payPrevFull } };
  }
  function applyPayCache_(d){
    state.payFull = d.data || []; state.payPrevFull = d.prevData || []; state.payPrevMonth = d.prevMonth;
    state.payLocked = !!d.locked;
    state.payLockInfo = d.lockInfo || null;
    if($('payReturn') && document.activeElement !== $('payReturn')) $('payReturn').value = (d.returnRate!=null ? d.returnRate : 0);
    renderPayLockUI();
    renderPayChannelFilterMenu();
    renderPayFiltered_();
    renderCkWarn();
  }

  /** Tính lương tháng này + tháng trước trong 1 lượt gọi (computePayrollWithPrev).
   *  opts.silent=true: làm mới ngầm (không chặn màn hình, không báo lỗi, không ghi đè nếu bạn đang nhập dở). */
  function calcPayroll(opts){
    opts = (opts && typeof opts === 'object' && opts.silent) ? opts : {};
    var month = $('payMonth') ? $('payMonth').value : '';
    if(!month) return;
    var ver = state.payCacheVer || 0;
    if(!opts.silent) overlay(true);
    google.script.run.withSuccessHandler(function(res){
      if(!opts.silent) overlay(false);
      if(authGate(res)) return;
      if(!res||!res.success){ if(!opts.silent) toast((res&&res.error)||'Không tính được lương.', true); return; }
      var d = { data: res.data||[], locked: !!res.locked, lockInfo: res.lockInfo||null, returnRate: res.returnRate, prevMonth: res.prevMonth, prevData: res.prevData };
      var stillValid = ((state.payCacheVer||0) === ver); // nếu giữa chừng có thao tác ghi dữ liệu thì bỏ qua kết quả cũ
      if(opts.silent && (!stillValid || state.payDirty || $('payMonth').value !== month)) return;
      applyPayCache_(d);
      if(stillValid) savePayCache_(month);
    }).withFailureHandler(function(e){ if(opts.silent) return; overlay(false); onFailure(e); }).computePayrollWithPrev(AUTH.token, month, []);
  }

  /** Hiện/ẩn nút Chốt/Mở chốt + banner trạng thái tháng lương. */
  function renderPayLockUI(){
    var locked = !!state.payLocked;
    var info = state.payLockInfo || null;
    var isOwner = AUTH.role === 'owner';
    if($('payLockBtn')) $('payLockBtn').style.display = (isOwner && !locked) ? '' : 'none';
    if($('payUnlockBtn')) $('payUnlockBtn').style.display = (isOwner && locked) ? '' : 'none';
    var badge = $('payLockBadge');
    if(!badge) return;
    if(locked && info){
      badge.style.display = '';
      badge.classList.remove('mo-chot');
      badge.innerHTML = '<span class="lock-icon">🔒</span> Tháng này <b>đã được chốt</b> bởi <b>'+esc(info.by)+'</b> lúc '+esc(info.at)
        + (info.note ? (' · Ghi chú: '+esc(info.note)) : '')
        + '. ' + (isOwner ? 'Bạn (Owner) vẫn sửa được — hệ thống tự cập nhật lại; Lead/nhân viên khác không sửa được nữa.' : 'Chỉ Owner mới sửa được lúc này.');
    } else {
      badge.style.display = 'none';
    }
  }

  function lockPayrollMonthUI(){
    var month = $('payMonth') ? $('payMonth').value : ''; if(!month) return;
    if(TK.local === false && !TK.months[month] && !TK.loading){ overlay(true); tkEnsure_(month, function(){ overlay(false); lockPayrollMonthUI(); }); return; } // lấy số TikTok của tháng trước khi nhắc
    var note = prompt('Ghi chú khi chốt lương (không bắt buộc):') || '';
    var missN = (ckWithCfg_(month, ckMissingByChan_, true)||[]).reduce(function(s,x){ return s+x.n; }, 0);
    confirmDialog(tkLockNote_(month)+(missN ? '⚠ Còn '+missN+' dòng nhân viên thiếu mốc thưởng hoặc đơn giá, lương thưởng của họ đang bị tính thiếu.\n\n' : '')+'Chốt lương tháng '+month+'?\n\nSau khi chốt, kết quả được LƯU CỐ ĐỊNH (snapshot) — Lead/nhân viên không sửa điểm, thưởng hỗ trợ được nữa. Bạn (Owner) vẫn sửa được, hệ thống sẽ tự cập nhật lại.', function(){
      overlay(true);
      google.script.run.withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Chốt lương thất bại.', true); return; }
        invalidatePayCache();
        toast('🔒 Đã chốt lương tháng '+month+' ('+res.count+' nhân viên).');
        calcPayroll();
      }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).chotLuongThang(AUTH.token, month, note);
    }, {title:'🔒 Chốt lương tháng', okText:'Chốt lương', danger:true});
  }
  function unlockPayrollMonthUI(){
    var month = $('payMonth') ? $('payMonth').value : ''; if(!month) return;
    var reason = prompt('Lý do mở chốt (không bắt buộc):') || '';
    confirmDialog('Mở chốt lương tháng '+month+' để chỉnh sửa lại?', function(){
      overlay(true);
      google.script.run.withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Mở chốt thất bại.', true); return; }
        invalidatePayCache();
        toast('🔓 Đã mở chốt tháng '+month+'.');
        calcPayroll();
      }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).moChotLuongThang(AUTH.token, month, reason);
    }, {title:'🔓 Mở chốt lương', okText:'Mở chốt'});
  }

  /** Lấy thêm tổng thu nhập tháng TRƯỚC (theo tên) để hiện chênh lệch trong renderPayResult, rồi mới render + tắt overlay. */
  /** Chỉ TẢI dữ liệu tháng trước + lưu vào state — KHÔNG tự render/tắt overlay (để nơi gọi
   *  tự phối hợp chạy song song với lượt gọi khác, thay vì luôn phải đợi tuần tự). */
  function fetchPrevMonthSummary(month, done){
    var prevMonth = prevMonthStr(month);
    if(!prevMonth){ state.payPrevFull = []; state.payPrevMonth = null; if(done) done(); return; }
    if(state.payPrevFull && state.payPrevMonth === prevMonth){ if(done) done(); return; } // đã có, lưu tháng này không làm đổi tháng trước
    google.script.run
      .withSuccessHandler(function(pres){
        var prevData = (pres && pres.success) ? (pres.data||[]) : [];
        state.payPrevFull = prevData; state.payPrevMonth = prevMonth;
        if(done) done();
      })
      .withFailureHandler(function(){ state.payPrevFull = []; state.payPrevMonth = null; if(done) done(); })
      .computePayroll(AUTH.token, prevMonth, []);
  }

  function ensurePayCompareContainer_(){
    if($('payCompareCard')) return $('payCompareCard');
    var resultEl = $('payResult');
    if(!resultEl || !resultEl.parentNode) return null;
    resultEl.insertAdjacentHTML('beforebegin', '<div class="card" id="payCompareCard" style="margin-bottom:14px; display:none;"></div>');
    return $('payCompareCard');
  }
  /** So sánh số nhân sự + breakdown chi phí lương với tháng trước (lương giờ / thưởng KPI / thưởng hỗ trợ / lương cứng). */
  function renderPayCompareCard(data){
    var box = ensurePayCompareContainer_(); if(!box) return;
    var prev = state.payPrevSummary;
    if(!prev){ box.style.display = 'none'; return; }

    var curCount = data.length;
    var curHoursPay = data.reduce(function(s,p){ return s+(Number(p.hoursPay)||0); }, 0);
    var curBonus = data.reduce(function(s,p){ return s+(Number(p.bonus)||0); }, 0);
    var curHoTro = data.reduce(function(s,p){ return s+(Number(p.hoTro)||0); }, 0);
    var curLuongCung = data.reduce(function(s,p){ return s+(Number(p.luongCung)||0); }, 0);
    var curProbation = data.reduce(function(s,p){ return s+(Number(p.probation)||0); }, 0);
    var curTotal = data.reduce(function(s,p){ return s+(Number(p.total)||0); }, 0);

    var curNamesLower = {}; data.forEach(function(p){ curNamesLower[p.name.toLowerCase()] = true; });
    var prevNamesLower = {}; (prev.names||[]).forEach(function(n){ prevNamesLower[n.toLowerCase()] = true; });
    var newNames = data.filter(function(p){ return !prevNamesLower[p.name.toLowerCase()]; }).map(function(p){ return p.name; });
    var leftNames = (prev.names||[]).filter(function(n){ return !curNamesLower[n.toLowerCase()]; });

    function diffLine(label, cur, prevV){
      var d = cur - prevV;
      var pctTxt = '';
      if(prevV !== 0){ var pct = d/prevV*100; pctTxt = ' (' + (pct>0?'+':'') + pct.toFixed(0) + '%)'; }
      else if(d !== 0){ pctTxt = ' (mới)'; }
      var arrow = d > 0 ? '▲' : (d < 0 ? '▼' : '—');
      var color = d > 0 ? '#dc2626' : (d < 0 ? '#059669' : '#9ca3af'); // chi phí tăng -> đỏ để chú ý; giảm -> xanh
      var sign = d > 0 ? '+' : '';
      return '<div style="display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px dashed var(--line); font-size:13px;">'
        + '<span>'+label+'</span>'
        + '<span>'+fmtVND(cur)+'đ &nbsp;<span style="color:'+color+';font-weight:600">'+arrow+' '+sign+fmtVND(Math.abs(d))+'đ'+pctTxt+'</span></span>'
      + '</div>';
    }

    var countDiff = curCount - prev.count;
    var countArrow = countDiff > 0 ? '▲' : (countDiff < 0 ? '▼' : '—');
    var countColor = countDiff > 0 ? '#1d4ed8' : (countDiff < 0 ? '#dc2626' : '#9ca3af');
    var countSign = countDiff > 0 ? '+' : '';

    var html = '<h3 style="margin:0 0 12px;">📊 So sánh với tháng trước ('+esc(prev.month)+')</h3>'
      + '<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0 12px; border-bottom:1.5px solid var(--line); margin-bottom:4px;">'
        + '<span style="font-weight:600">Số nhân sự có lương</span>'
        + '<span style="font-size:15px; font-weight:700;">'+curCount+' người &nbsp;<span style="color:'+countColor+';font-size:13px;">'+countArrow+' '+countSign+countDiff+'</span> <span class="kdim">(tháng trước '+prev.count+')</span></span>'
      + '</div>'
      + diffLine('💰 Lương giờ', curHoursPay, prev.hoursPay)
      + diffLine('🏆 Thưởng KPI', curBonus, prev.bonus)
      + diffLine('🎁 Thưởng hỗ trợ', curHoTro, prev.hoTro)
      + diffLine('💼 Lương cứng', curLuongCung, prev.luongCung)
      + diffLine('🧪 Thử việc', curProbation, prev.probation || 0)
      + '<div style="display:flex; justify-content:space-between; padding:10px 0 0; margin-top:4px; font-weight:700; font-size:14px;">'
        + '<span>Tổng quỹ lương</span>'
        + '<span>'+fmtVND(curTotal)+'đ</span>'
      + '</div>';

    if(newNames.length) html += '<p class="hint" style="margin-top:10px;">🆕 <b>Nhân sự mới</b> (chưa có lương tháng trước): '+newNames.map(esc).join(', ')+'</p>';
    if(leftNames.length) html += '<p class="hint" style="margin-top:6px;">👋 <b>Có lương tháng trước nhưng KHÔNG có tháng này</b>: '+leftNames.map(esc).join(', ')+'</p>';

    box.innerHTML = html;
    box.style.display = '';
  }

  /** Xuất bảng lương chi tiết theo kênh (.xlsx) — mở link tải trong tab mới. */
  function exportPayrollXlsxUI(){
    var month = $('payMonth') ? $('payMonth').value : '';
    if(!month){ toast('Chọn tháng trước khi xuất.', true); return; }
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Xuất Excel thất bại.', true); return; }
        if(res.base64){
          var bin = atob(res.base64), arr = new Uint8Array(bin.length);
          for(var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
          var blob = new Blob([arr], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
          var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = res.fileName;
          document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        } else if(res.url){ window.open(res.url, '_blank'); }
        toast('✓ Đã tạo file "'+res.fileName+'" — đang tải xuống.');
      })
      .withFailureHandler(function(e){ overlay(false); onFailure(e); })
      .exportPayrollXlsx(AUTH.token, month, state.payChannelFilter||[]);
  }

  function renderPayResult(){
    var data = state.payResult||[], ed = PERM.salaryEditable, grand = 0;
    var el = $('payResult'); if(!el) return;
    renderPayCompareCard(data);
    if(!data.length){
      el.innerHTML = '<div class="card"><div class="empty"><div class="big">💰</div>Chưa có dữ liệu lương trong tháng này.</div></div>';
      if($('payTotal')) $('payTotal').textContent = '0đ'; return;
    }
    var zeroWarnNames = [];
    el.innerHTML = data.map(function(p){
      grand += p.total;
      // FIX 5: đọc điểm ưu tiên từ cấp nhân viên (p.diem), fallback lines[0].diem cho tương thích ngược
      var diem = (p.diem != null) ? p.diem : ((p.lines[0] && p.lines[0].diem) || 0);
      var diemCell = ed
        ? '<input type="number" class="pay-diem" data-name="'+esc(p.name)+'" value="'+diem+'" min="0" step="0.1">'
        : '<b>'+diem+'</b>';
      if(p.diemDefault) diemCell += ' <span class="kdim">(mặc định theo tháng trước đã chốt — sửa nếu cần rồi bấm "Cập nhật &amp; tính lương")</span>';
      var lines = p.lines.map(function(l){
        var hasMoc = (l.mocGmvh != null); // dữ liệu cũ (tháng đã chốt trước bản cập nhật) sẽ không có — ẩn phần công thức nếu thiếu
        var kBreakdown = hasMoc
          ? '<div style="margin-top:6px; font-size:11.5px; color:var(--text-faint); line-height:1.7;">'
            + (l.rank?'<div>Mốc theo <b>rank '+esc(l.rank)+'</b></div>':'')
            + (l.gop?'<div>Tính <b>gộp '+l.gop.channels.length+' kênh</b> ('+l.gop.channels.map(esc).join(', ')+'): GMV <b>'+fmtVND(l.gop.gmv)+'</b> · <b>'+l.gop.hours+'h</b>. Hệ số chung cho mọi kênh, thưởng chia theo NMV từng kênh.</div>':'')
            + '<div>K1 (GMV/h): mốc <b>'+fmtVND(l.mocGmvh)+'</b> → thực tế <b>'+fmtVND(l.gop?l.gop.gmvh:l.gmvh)+'</b> → hệ số <b>'+l.k1+'</b> <span class="kdim">(hệ số x'+l.hesoGmvh+' · trần '+l.tranGmvh+')</span></div>'
            + '<div>K2 ('+(l.theoGmv?'GMV tháng':'NMV')+'): mốc <b>'+fmtVND(l.mocNmv)+'</b> → thực tế <b>'+fmtVND(l.theoGmv?(l.gop||l).gmv:(l.gop||l).nmv)+'</b> → hệ số <b>'+l.k2+'</b> <span class="kdim">(hệ số x'+l.hesoNmv+' · trần '+l.tranNmv+')</span></div>'
            + '<div>K3 (Điểm phòng live): mốc <b>'+l.mocDiem+'</b> → thực tế <b>'+l.diem+'</b> → hệ số <b>'+l.k3+'</b> <span class="kdim">(hệ số x'+l.hesoDiem+' · trần '+l.tranDiem+')</span></div>'
            + (l.hesoGio>0?'<div>K4 (Giờ live): mục tiêu <b>'+(l.gioMucTieu||0)+'h</b> → thực tế <b>'+(l.gop||l).hours+'h</b> → hệ số <b>'+l.k4+'</b> <span class="kdim">(hệ số x'+l.hesoGio+' · trần '+l.tranGio+')</span></div>':'')
            + '<div style="margin-top:4px; padding-top:4px; border-top:1px dashed var(--line); color:var(--text);">'
              + (l.khongDatMinGmv?'<span class="pay-nomin">⛔ GMV '+fmtVND((l.gop||l).gmv)+'đ chưa đạt mức tối thiểu '+fmtVND(l.minGmv)+'đ → không nhận thưởng</span><br>':'')+'Công thức: % '+(l.role==='Host'?'Host':'Trợ live')+' (<b>'+(l.pctApplied*100).toFixed(2)+'%</b>) × Tổng hệ số (<b>'+l.tongHeSo+'</b>) × NMV (<b>'+fmtVND(l.nmv)+'</b>) = <b style="color:var(--accent)">'+fmtVND(l.thuong)+'đ</b>'
            + '</div>'
          + '</div>'
          : '';
        return '<div class="payline">'
          + '<div class="payline-head"><span class="pill '+(l.role==='Host'?'host':'la')+'">'+(l.role==='Host'?'Host':'Trợ live')+'</span> <b>'+esc(l.channel)+'</b><span class="payline-bonus">+'+fmtVND(l.thuong)+'đ</span></div>'
          + '<div class="payline-grid">'
            + '<span>Giờ <b>'+l.hours+'h</b></span>'
            + '<span>GMV <b>'+fmtVND(l.gmv)+'</b></span>'
            + '<span>GMV/h <b>'+fmtVND(l.gmvh)+'</b></span>'
            + '<span>NMV <b>'+fmtVND(l.nmv)+'</b></span>'
            + '<span>Hệ số <b>'+l.tongHeSo+'</b> <span class="kdim">(K1 '+l.k1+'·K2 '+l.k2+'·K3 '+l.k3+(l.k4?'·K4 '+l.k4:'')+')</span></span>'
            + '<span>Lương giờ <b>'+fmtVND(l.hoursPay)+'</b></span>'
          + '</div>'
          + ((l.holidayDays && l.holidayDays.length)
              ? '<div style="margin-top:6px;font-size:12.5px;color:#9a6a00;">🎉 Ngày lễ: '
                + l.holidayDays.map(function(d){ return d.date.slice(8,10)+'/'+d.date.slice(5,7)+' <b>×'+d.mult+'</b> ('+d.hours+'h)'; }).join(' · ')
                + ' → lương giờ cộng thêm <b>'+fmtVND(l.holidayExtra)+'đ</b> (đã nằm trong "Lương giờ")</div>'
              : '')
          + (l.specialHours ? '<div class="pay-special">⏰ Giờ đặc biệt: '+(l.special||[]).map(function(x){ return esc(x.name)+' <b>+'+x.hours+'h</b>'; }).join(' · ')+' → lương giờ cộng thêm <b>'+fmtVND(l.specialPay)+'đ</b> (đã nằm trong "Lương giờ")</div>' : '')
          + kBreakdown
          + '</div>';
      }).join('');
      var extraBadges = '';
      if(p.probation) extraBadges += '<span class="pill" style="background:#fff3d6;color:#9a6a00;margin-left:6px">🧪 Thử việc '+fmtVND(p.probation)+'đ</span>';
      var pureProb = !!(p.isProbation && (!p.lines || !p.lines.length));
      var probBlock = (p.probationItems && p.probationItems.length)
        ? '<div class="pay-emp-hotro" style="flex-direction:column; align-items:flex-start; gap:4px;"><b class="sub-hotro" style="color:#9a6a00">🧪 Lương thử việc (nhập tay, không chấm công):</b>'
          + p.probationItems.map(function(it){
              return '<div style="font-size:13px;">• '+(it.channel?('<b>'+esc(it.channel)+'</b> · '):'')+'<b>'+fmtVND(it.amount)+'đ</b>'+(it.note?(' <span class="kdim">— '+esc(it.note)+'</span>'):'')+'</div>';
            }).join('')
          + '</div>'
        : '';
      if(p.luongCung) extraBadges += '<span class="pill" style="background:#e4dcfb;color:#5b3fb0;margin-left:6px">💼 Lương cứng '+fmtVND(p.luongCung)+'đ</span>';
      // ⚠️ Cảnh báo: có ca live trong tháng nhưng tổng lương tính ra = 0đ (VD chưa cấu hình đơn giá/mốc thưởng)
      var hasZeroWarn = !!(p.lines && p.lines.length && p.total === 0);
      if(hasZeroWarn) zeroWarnNames.push(p.name);
      if(hasZeroWarn) extraBadges += '<span class="pill" style="background:#fee2e2;color:#b91c1c;margin-left:6px">⚠️ Có ca live nhưng lương = 0đ</span>';
      var hoTroItems = (p.hoTroItems && p.hoTroItems.length) ? p.hoTroItems : [{channel:'', amount:0, note:''}];
      var hoTroRowsHtml = hoTroItems.map(hotroItemHTML).join('');
      var hoTroBlock = '<div class="pay-emp-hotro">'
        + '<b class="sub-hotro">🎁 Thưởng hỗ trợ:</b>'
        + '<div class="hotro-list">'+hoTroRowsHtml+'</div>'
        + '<button type="button" class="hotro-add-btn">+ Thêm dòng</button>'
        + '</div>';
      // So với tháng trước
      var diffBadge = '';
      var prevMap = state.payResultPrevMap || {};
      var prevTotal = prevMap[p.name.toLowerCase()];
      if(prevTotal != null){
        var diff = p.total - prevTotal;
        var pctTxt = '';
        if(prevTotal !== 0){
          var pct = diff / prevTotal * 100;
          pctTxt = ' (' + (pct > 0 ? '+' : '') + pct.toFixed(0) + '%)';
        }
        var arrow = diff > 0 ? '▲' : (diff < 0 ? '▼' : '—');
        var color = diff > 0 ? '#059669' : (diff < 0 ? '#dc2626' : '#9ca3af');
        var sign = diff > 0 ? '+' : '';
        diffBadge = ' · <span style="color:'+color+';font-weight:600">'+arrow+' '+sign+fmtVND(diff)+'đ'+pctTxt+'</span> <span class="kdim">so tháng trước</span>';
      } else {
        diffBadge = ' · <span class="kdim">chưa có dữ liệu tháng trước</span>';
      }
      return '<div class="card pay-emp" data-name="'+esc(p.name)+'"'+(hasZeroWarn?' style="border:1.5px solid #fca5a5"':'')+'>'
        + '<div class="pay-emp-head" data-toggle>'
          + '<div><div class="pay-emp-name">'+esc(p.name)+extraBadges+'</div>'
          + '<div class="pe-sub">'+(pureProb ? 'Nhân sự thử việc' : ('Lương giờ '+fmtVND(p.hoursPay)+' · Thưởng '+fmtVND(p.bonus)))+diffBadge+'</div></div>'
          + '<div class="pe-total">'+fmtVND(p.total)+'đ <span class="pe-caret">▾</span></div>'
        + '</div>'
        + (pureProb ? '' : '<div class="pay-emp-diem">⭐ Điểm phòng live tháng: '+diemCell+'</div>')
        + (pureProb ? '' : hoTroBlock)
        + probBlock
        + '<div class="pay-emp-body">'+lines+'</div>'
        + '</div>';
    }).join('');
    var warnBanner = zeroWarnNames.length
      ? '<div style="background:#fef2f2; border:1.5px solid #fecdd3; border-radius:10px; padding:12px 16px; margin-bottom:14px; color:#7f1d1d; font-size:13.5px;">'
        + '⚠️ <b>'+zeroWarnNames.length+' nhân sự có ca live trong tháng nhưng tổng lương = 0đ</b>: '+zeroWarnNames.map(esc).join(', ')
        + '. Kiểm tra lại <b>đơn giá giờ</b> hoặc <b>mốc thưởng</b> ở tab Cấu hình.'
      + '</div>'
      : '';
    el.innerHTML = warnBanner + el.innerHTML;
    if($('payTotal')) $('payTotal').textContent = fmtVND(grand)+'đ';
    Array.prototype.forEach.call(el.querySelectorAll('[data-toggle]'), function(h){
      h.onclick = function(){ h.parentNode.classList.toggle('open'); };
    });
    bindHotroSectionEvents(el);
    state.payDirty = false;
  }

  /* Thưởng hỗ trợ — mỗi dòng gồm Kênh (tuỳ chọn) + Số tiền + Ghi chú.
     Hiển thị NGAY DƯỚI mỗi nhân sự trong kết quả bảng lương (không phải card riêng). */
  function hotroItemHTML(item){
    item = item || {};
    var chanOpts = '<option value="">— Kênh (tuỳ chọn) —</option>' + (state.channels||[]).map(function(c){
      return '<option value="'+esc(c)+'"'+(c===item.channel?' selected':'')+'>'+esc(c)+'</option>';
    }).join('');
    return '<div class="hotro-item">'
      + '<select class="hotro-chan-select">'+chanOpts+'</select>'
      + '<input type="text" inputmode="numeric" class="numfmt pay-hotro" value="'+fmtThousand(item.amount||0)+'" placeholder="Số tiền">'
      + '<input type="text" class="pay-hotro-note" value="'+esc(item.note||'')+'" placeholder="Ghi chú">'
      + '<button type="button" class="hotro-remove-btn" title="Xoá dòng">✕</button>'
      + '</div>';
  }
  function bindHotroSectionEvents(scopeEl){
    Array.prototype.forEach.call(scopeEl.querySelectorAll('.hotro-remove-btn'), function(b){
      b.onclick = function(){ var it = b.closest('.hotro-item'); if(it) it.remove(); };
    });
    Array.prototype.forEach.call(scopeEl.querySelectorAll('.hotro-add-btn'), function(b){
      b.onclick = function(){
        var list = b.previousElementSibling;
        if(!list) return;
        list.insertAdjacentHTML('beforeend', hotroItemHTML({}));
        var newItem = list.lastElementChild;
        newItem.querySelector('.hotro-remove-btn').onclick = function(){ newItem.remove(); };
      };
    });
  }

  // FIX 4: Viết lại tuần tự — thu tất cả input TRƯỚC (điểm + thưởng hỗ trợ), rồi gửi
  // trong 1 lần gọi saveMonthUpdate (backend: lưu hoàn huỷ + điểm + thưởng hỗ trợ + tính lương).
  function updateAndCalc(after){
    after = typeof after === 'function' ? after : null;
    var month = $('payMonth') ? $('payMonth').value : ''; if(!month) return;
    var ret = Number($('payReturn').value)||0;
    // Thu tất cả điểm cần lưu TRƯỚC (snapshot DOM để không bị đè khi render lại)
    var diems = Array.prototype.slice.call(document.querySelectorAll('.pay-diem')).map(function(inp){
      return { name: inp.getAttribute('data-name'), diem: Number(inp.value)||0 };
    });
    // Thu tất cả dòng thưởng hỗ trợ của TỪNG nhân sự (nằm ngay dưới mỗi card)
    var hoTroList = [];
    Array.prototype.forEach.call(document.querySelectorAll('.pay-emp'), function(card){
      var name = card.getAttribute('data-name');
      if(!name) return;
      var before = hoTroList.length;
      Array.prototype.forEach.call(card.querySelectorAll('.hotro-item'), function(item){
        var ch = item.querySelector('.hotro-chan-select').value;
        var amt = unfmtNum(item.querySelector('.pay-hotro').value);
        var note = item.querySelector('.pay-hotro-note').value.trim();
        if(amt === 0 && !note && !ch) return; // bỏ dòng rỗng
        hoTroList.push({ name: name, channel: ch, amount: amt, note: note });
      });
      // Xoá hết các dòng hỗ trợ đang có: gửi 1 dòng trống để máy chủ biết mà xoá
      if(hoTroList.length === before && (state.payResult||[]).some(function(p){ return p.name === name && (p.hoTroItems||[]).length; })) hoTroList.push({ name:name, channel:'', amount:0, note:'' });
    });
    overlay(true);
    invalidatePayCache(); // đang ghi dữ liệu -> bỏ mọi kết quả làm mới ngầm đang bay
    var saveDone = false, prevDone = false, saveOk = false;
    function finishIfReady(){
      if(!saveDone || !prevDone) return;
      overlay(false);
      if(saveOk){ renderPayLockUI(); state.payDirty = false; if(after) after(); else { renderPayChannelFilterMenu(); renderPayFiltered_(); } savePayCache_(month); toast('Đã cập nhật & tính lại lương.'); }
    }
    google.script.run.withSuccessHandler(function(res){
      saveDone = true;
      if(authGate(res)) { finishIfReady(); return; }
      if(!res || !res.success){ toast((res && res.error) || 'Cập nhật thất bại.', true); finishIfReady(); return; }
      saveOk = true;
      state.payFull = res.data||[];
      state.payLocked = !!res.locked;
      state.payLockInfo = res.lockInfo || null;
      if($('payReturn') && document.activeElement !== $('payReturn')) $('payReturn').value = (res.returnRate!=null?res.returnRate:0);
      finishIfReady();
    }).withFailureHandler(function(e){ saveDone = true; onFailure(e); finishIfReady(); }).saveMonthUpdate(AUTH.token, month, ret, diems, hoTroList, state.payChannelFilter||[], true);

    fetchPrevMonthSummary(month, function(){ prevDone = true; finishIfReady(); });
  }

  /* ===================== CẤU HÌNH THƯỞNG (kênh / gộp & giờ đặc biệt / rank) =====================
   * Mọi thay đổi được giữ nháp tới khi bấm Lưu, kể cả khi đổi kênh hay đổi mục.
   *   CK.draft: 'moc|tên|kênh|vai trò|f' (f: g=GMV/h, n=mốc tháng, h=giờ, m=GMV tối thiểu, rank) và 'gio|tên|kênh hoặc rỗng|vai trò'
   *   CK.nv:    tên -> { name, gop, slots } (tính gộp kênh + khung giờ đặc biệt)
   * Kênh '*' = mốc của người tính thưởng gộp mọi kênh. Mốc, rank, gộp, giờ đặc biệt áp dụng TỪ THÁNG đang chọn trở đi. */
  var CK = { pane:'kenh', chan:'', month:'', q:'', draft:{}, nv:{}, sel:{}, sep:{}, extra:[], idle:false, saving:false, nvQ:'', nvChan:'', nvF:'', nvSel:{}, rankEdit:null, assign:null };
  function ckL_(s){ return String(s==null?'':s).trim().toLowerCase(); }
  function ckRole_(pos){ return pos === 'Host Live' ? 'Host' : 'Tro'; }
  function ckRoleName_(role){ return role === 'Host' ? 'Host' : 'Trợ live'; }
  function ckMonth_(){ return CK.month || curMonthStr(); }
  function ckMonthVN_(m){ return String(m||'').split('-').reverse().join('/'); }
  function ckOwner_(){ return AUTH.role === 'owner'; }
  function ckCfg_(){ return state.payCfg || {}; }
  function ckNum_(v){ return (Math.round(v*100)/100).toLocaleString('vi-VN'); }
  function ckMoc_(name, chan, role){
    var ln = ckL_(name), lc = ckL_(chan);
    return (ckCfg_().moc||[]).filter(function(m){ return ckL_(m.name)===ln && ckL_(m.channel)===lc && m.role===role; })[0] || null;
  }
  function ckRank_(id){ return id ? (ckCfg_().ranks||[]).filter(function(r){ return r.id===id; })[0] || null : null; }
  function ckRateRow_(name, chan){
    var ln = ckL_(name), lc = ckL_(chan);
    return (ckCfg_().hourly||[]).filter(function(h){ return ckL_(h.name)===ln && ckL_(h.channel)===lc; })[0] || null;
  }
  /** Đơn giá đang áp dụng: giá riêng của kênh nếu có, không thì giá chung. */
  function ckRate_(name, chan){
    var own = ckRateRow_(name, chan), def = ckRateRow_(name, ''), sep = !!CK.sep[ckL_(name)+'|'+chan];
    var src = own || def || { host:0, tro:0 };
    return { scope:(own || sep) ? chan : '', saved:!!own, host:Number(src.host)||0, tro:Number(src.tro)||0 };
  }
  function ckNvSaved_(name){ var ln = ckL_(name), x = (ckCfg_().nv||[]).filter(function(n){ return ckL_(n.name)===ln; })[0]; return { gop:!!(x&&x.gop), slots:(x&&x.slots)||[] }; }
  function ckNv_(name){ return CK.nv[ckL_(name)] || ckNvSaved_(name); }
  function ckNvSet_(name, patch){
    var k = ckL_(name), o = ckNv_(name), s = ckNvSaved_(name);
    var n = { name:name, gop:patch.gop!=null?patch.gop:o.gop, slots:(patch.slots||o.slots).slice().sort() };
    if(n.gop===s.gop && n.slots.join('|')===s.slots.slice().sort().join('|')) delete CK.nv[k]; else CK.nv[k] = n;
  }
  /** Gom ca đã đóng trong tháng theo Kênh × Nhân viên × Vai trò (đúng cách máy chủ gom khi tính lương); kênh '*' là tổng mọi kênh. */
  function ckStats_(month){
    var out = {};
    (state.records||[]).forEach(function(r){
      if(r.open || !r.name || String(r.date).slice(0,7) !== month) return;
      var role = ckRole_(r.position);
      [r.channel, '*'].forEach(function(ch){
        var k = ckL_(r.name)+'|'+ckL_(ch)+'|'+role;
        var o = out[k] || (out[k] = { name:r.name, chan:ch, role:role, hours:0, gmv:0, shifts:0 });
        o.hours += Number(r.hours)||0; o.gmv += Number(r.gmv)||0; o.shifts++;
      });
    });
    return out;
  }
  function ckChans_(){
    var sc = ckCfg_().scopeChannels;
    return (state.channels||[]).filter(function(c){ return !sc || sc.indexOf(c.toLowerCase())>=0; });
  }
  function ckHasGoal_(m){ return !!m && (!!ckRank_(m.rankId) || m.mocGmvh>0 || m.mocNmv>0); }
  function ckHasMoc_(chan){ return chan==='*' || (ckCfg_().moc||[]).some(function(m){ return ckL_(m.channel)===ckL_(chan) && ckHasGoal_(m); }); }
  /** Dòng này đang thiếu gì (theo dữ liệu ĐÃ LƯU, để dòng không nhảy chỗ khi đang gõ). */
  function ckMissing_(r){
    if(!(r.hours > 0)) return [];
    var miss = [], m = ckMoc_(r.name, r.chan, r.role), rk = m && ckRank_(m.rankId);
    if(r.chan!=='*' && !(ckRate_(r.name, r.chan)[r.role==='Host'?'host':'tro'] > 0)) miss.push('đơn giá');
    if(r.chan!=='*' && ckNvSaved_(r.name).gop) return miss; // người tính gộp không dùng mốc từng kênh
    if(!ckHasMoc_(r.chan)) return miss;
    if(!rk && !(m && m.mocGmvh>0 && m.mocNmv>0)) miss.push(m && (m.mocGmvh>0 || m.mocNmv>0) ? (m.mocGmvh>0?'mốc NMV':'mốc GMV/h') : 'mốc thưởng');
    else if(Number((ckCfg_().chung||{}).heso_gio)>0 && !((rk?rk.gio:m.gio)>0)) miss.push('giờ mục tiêu');
    return miss;
  }
  function ckRows_(chan, month){
    var stats = ckStats_(month), rows = [], seen = {}, lc = ckL_(chan);
    function push(r){ var k = ckL_(r.name)+'|'+r.role; if(seen[k]) return; seen[k] = 1; r.chan = chan; r.miss = ckMissing_(r); rows.push(r); }
    CK.extra.forEach(function(x){ if(x.chan===chan){ var s = stats[ckL_(x.name)+'|'+lc+'|'+x.role]; push({ name:x.name, role:x.role, hours:s?s.hours:0, gmv:s?s.gmv:0, shifts:s?s.shifts:0, added:true }); } });
    Object.keys(stats).forEach(function(k){ var s = stats[k]; if(ckL_(s.chan)===lc) push({ name:s.name, role:s.role, hours:s.hours, gmv:s.gmv, shifts:s.shifts }); });
    (ckCfg_().moc||[]).forEach(function(m){ if(ckL_(m.channel)===lc && ckHasGoal_(m)) push({ name:m.name, role:m.role, hours:0, gmv:0, shifts:0 }); });
    return rows.sort(function(a,b){ return (b.added?1:0)-(a.added?1:0) || b.hours-a.hours || a.name.localeCompare(b.name,'vi'); });
  }
  /** Gom các vị trí của cùng 1 người ở cùng 1 kênh thành 1 cụm liền nhau (Host trước, Trợ live sau). byName: cụm của cùng 1 người đứng cạnh nhau. */
  function ckGroups_(rows, byName){
    var map = {}, list = [], total = {};
    rows.forEach(function(r){
      var k = ckL_(r.name)+'|'+r.chan, g = map[k]; if(!g){ g = map[k] = { name:r.name, rows:[], hours:0, shifts:0, miss:0, added:false }; list.push(g); }
      g.rows.push(r); g.hours += r.hours; g.shifts += r.shifts; g.miss += r.miss.length ? 1 : 0; g.added = g.added || !!r.added;
      total[ckL_(r.name)] = (total[ckL_(r.name)]||0) + r.hours;
    });
    list.forEach(function(g){ g.rows.sort(function(x,y){ return x.role===y.role ? 0 : x.role==='Host' ? -1 : 1; }); g.rows.forEach(function(r,i){ r.sub = i>0; }); });
    return list.sort(function(x,y){
      return (y.added?1:0)-(x.added?1:0) || (byName ? total[ckL_(y.name)]-total[ckL_(x.name)] || x.name.localeCompare(y.name,'vi') : 0) || y.hours-x.hours || x.name.localeCompare(y.name,'vi');
    });
  }
  /** Cặp mốc nhập tay được nhiều người cùng kênh + vai trò dùng nhất. */
  function ckSuggest_(chan, role){
    var cnt = {}, total = 0, best = null;
    (ckCfg_().moc||[]).forEach(function(m){
      if(ckL_(m.channel)!==ckL_(chan) || m.role!==role || m.rankId || !(m.mocGmvh>0 && m.mocNmv>0)) return;
      total++; var k = m.mocGmvh+'|'+m.mocNmv; var o = cnt[k] || (cnt[k] = { g:m.mocGmvh, n:m.mocNmv, c:0 }); o.c++;
      if(!best || o.c > best.c || (o.c === best.c && o.n > best.n)) best = o;
    });
    return best ? { g:best.g, n:best.n, c:best.c, total:total } : null;
  }
  function ckReturn_(){
    var ch = ckCfg_().chung||{}, r = ch.hoan_huy!=null ? Number(ch.hoan_huy) : 30;
    if($('payMonth') && $('payMonth').value === ckMonth_() && state.payResult && $('payReturn') && $('payReturn').value !== '') r = Number($('payReturn').value)||0;
    return r/100;
  }
  /* ---- giá trị đã lưu / đang nháp ---- */
  function ckKey_(r, f){ var ln = ckL_(r.name); return f==='rate' ? ['gio',ln,ckRate_(r.name,r.chan).scope,r.role].join('|') : ['moc',ln,r.chan,r.role,f].join('|'); }
  function ckSaved_(r, f){
    if(f==='rate') return ckRate_(r.name, r.chan)[r.role==='Host'?'host':'tro'];
    var m = ckMoc_(r.name, r.chan, r.role);
    if(f==='rank') return m && ckRank_(m.rankId) ? m.rankId : '';
    return m ? (Number(f==='g'?m.mocGmvh:f==='n'?m.mocNmv:f==='h'?m.gio:m.minGmv)||0) : 0;
  }
  function ckVal_(r, f){ var d = CK.draft[ckKey_(r,f)]; return d ? d.v : ckSaved_(r,f); }
  function ckSet_(r, f, v){
    var k = ckKey_(r,f); v = f==='rank' ? String(v||'') : Number(v)||0;
    if(v === ckSaved_(r,f)) delete CK.draft[k]; else CK.draft[k] = { v:v, name:r.name, chan:r.chan, role:r.role, f:f, scope:f==='rate'?ckRate_(r.name,r.chan).scope:null };
  }
  /** Mốc đang áp dụng trên màn hình: theo rank (so GMV tháng) hoặc số nhập tay (so NMV tháng). */
  function ckGoal_(r){
    var rk = ckRank_(ckVal_(r,'rank'));
    return rk ? { rank:rk, g:rk.mocGmvh, n:rk.mocGmv, h:rk.gio, m:rk.minGmv } : { rank:null, g:ckVal_(r,'g'), n:ckVal_(r,'n'), h:ckVal_(r,'h'), m:ckVal_(r,'m') };
  }
  function ckDirtyRows_(){ var s = {}; Object.keys(CK.draft).forEach(function(k){ var d = CK.draft[k]; s[ckL_(d.name)+'|'+(d.f==='rate'?'gio'+d.scope:d.chan+d.role)] = 1; }); return Object.keys(s).length + Object.keys(CK.nv).length; }
  function ckSelKey_(r){ return ckL_(r.name)+'|'+r.chan+'|'+r.role; }

  function ckReachHTML_(r, f){
    if(!(r.hours > 0)) return '&nbsp;';
    var goal = ckGoal_(r), vat = Number((ckCfg_().chung||{}).vat)||1.08;
    var act = f==='g' ? r.gmv/r.hours : f==='h' ? r.hours : goal.rank ? r.gmv : r.gmv/vat*(1-ckReturn_()), moc = goal[f];
    return (f==='n' ? (goal.rank?'GMV ':'NMV ') : 'thực tế ')+(f==='h' ? ckNum_(act)+'h' : fmtShort(act))+(moc>0 ? ' · <b>'+Math.round(act/moc*100)+'%</b>' : '');
  }
  function ckMissHTML_(r){
    if(!r.miss.length) return '';
    var g = ckGoal_(r), full = (r.chan==='*' || ckVal_(r,'rate')>0) && (!ckHasMoc_(r.chan) || (r.chan!=='*' && ckNvSaved_(r.name).gop) || (g.g>0 && g.n>0 && (r.miss.indexOf('giờ mục tiêu')<0 || g.h>0)));
    return full ? '<div class="ck-miss ck-filled">Đã điền, chưa lưu</div>' : '<div class="ck-miss">Thiếu '+r.miss.join(', ')+'</div>';
  }
  function ckCode_(name){ var c = ''; (state.staffFull||[]).some(function(s){ if(ckL_(s.name)===ckL_(name)){ c = s.code||''; return true; } return false; }); return c; }
  function ckRowHTML_(r, i, showChan){
    var all = r.chan==='*', rate = all ? null : ckRate_(r.name, r.chan), goal = ckGoal_(r), code = all ? '' : ckCode_(r.name), gop = !all && ckNv_(r.name).gop;
    var sg = goal.rank ? null : ckSuggest_(r.chan, r.role);
    function inp(f, ph, lbl){
      var by = goal.rank && f!=='rate', v = by ? goal[f] : ckVal_(r,f), d = !by && !!CK.draft[ckKey_(r,f)], need = !v && !by && ((f==='rate' && r.hours>0) || ((f==='g'||f==='n') && r.miss.length && ckHasMoc_(r.chan)));
      return '<input type="text" inputmode="numeric" class="numfmt ck-in'+(d?' ck-dirty':'')+(need?' ck-need':'')+(by?' ck-byrank':'')+'" data-f="'+f+'"'+(by?' disabled title="Theo rank '+esc(goal.rank.name)+'"':'')+' aria-label="'+lbl+' của '+esc(r.name)+'" value="'+(v?fmtThousand(Math.round(v)):'')+'" placeholder="'+ph+'">';
    }
    var who = '<div class="ck-who"><div>'+(r.sub?'':all?'<b>Mốc '+ckRoleName_(r.role)+' (gộp)</b>':'<b>'+esc(r.name)+'</b>')+' <span class="pill '+(r.role==='Host'?'host':'la')+'">'+ckRoleName_(r.role)+'</span></div>'
      + '<div class="ck-sub">'+(showChan && !r.sub?'<b>'+esc(r.chan)+'</b> · ':'')+(r.hours>0 ? r.shifts+' ca · '+ckNum_(r.hours)+' giờ' : (r.shifts?r.shifts+' ca · 0 giờ':'chưa live tháng này'))+(code && !r.sub?' · <span class="ck-code">'+esc(code)+'</span>':'')+'</div>'
      + '<div class="ck-missbox">'+ckMissHTML_(r)+'</div></div>';
    var rateCell = all ? '<div class="ck-cell ck-norate"></div>' : '<div class="ck-cell" data-l="Đơn giá giờ">'+inp('rate','Chưa có','Đơn giá giờ')
        + '<button type="button" class="ck-scope" title="'+(rate.scope?'Giá này chỉ dùng cho kênh '+esc(r.chan)+'. Bấm để quay về giá chung.':'Giá này dùng cho mọi kênh của nhân viên. Bấm nếu muốn đặt giá riêng cho kênh này.')+'">'+(rate.scope?'Riêng kênh này':'Chung mọi kênh')+'</button></div>';
    var head = '<div class="ck-row'+(all?' ck-allrow':'')+(r.sub?' ck-subrow':'')+'" data-i="'+i+'">'
      + (all ? '<span></span>' : '<label class="ck-chk"><input type="checkbox" class="ck-sel"'+(CK.sel[ckSelKey_(r)]?' checked':'')+' aria-label="Chọn '+esc(r.name)+' '+ckRoleName_(r.role)+'"></label>') + who + rateCell;
    if(gop) return head + '<div class="ck-gopnote">Thưởng tính <b>gộp mọi kênh</b>, không dùng mốc riêng của kênh này. <button type="button" class="ck-scope ck-togop">Xem mốc gộp</button></div></div>';
    var rid = ckVal_(r,'rank'), rd = !!CK.draft[ckKey_(r,'rank')];
    return head
      + '<div class="ck-cell" data-l="Rank"><select class="ck-rank'+(rd?' ck-dirty':'')+'" aria-label="Rank của '+esc(r.name)+'"><option value="">Nhập tay</option>'
        + (ckCfg_().ranks||[]).filter(function(x){ return !x.role || x.role===r.role; }).map(function(x){ return '<option value="'+esc(x.id)+'"'+(x.id===rid?' selected':'')+'>'+esc(x.name)+'</option>'; }).join('')+'</select></div>'
      + '<div class="ck-cell" data-l="Mốc GMV/h">'+inp('g',sg?'VD '+fmtThousand(sg.g):'Chưa đặt','Mốc GMV/h')+'<span class="ck-sub ck-reach" data-r="g">'+ckReachHTML_(r,'g')+'</span></div>'
      + '<div class="ck-cell" data-l="Mốc tháng">'+inp('n',sg?'VD '+fmtThousand(sg.n):'Chưa đặt','Mốc tháng')+'<span class="ck-sub ck-reach" data-r="n">'+ckReachHTML_(r,'n')+'</span></div>'
      + '<div class="ck-cell" data-l="Giờ mục tiêu">'+inp('h','Không','Giờ mục tiêu')+'<span class="ck-sub ck-reach" data-r="h">'+ckReachHTML_(r,'h')+'</span></div>'
      + '<div class="ck-cell" data-l="GMV tối thiểu">'+inp('m','Không','GMV tối thiểu để có thưởng')+'<span class="ck-sub">'+(r.hours>0?'GMV '+fmtShort(r.gmv):'&nbsp;')+'</span></div>'
    + '</div>';
  }
  function ckNote_(){
    var c = ckCfg_().chung||{}, n = function(v){ return String(Number(v)||0).replace('.',','); };
    return '<details class="ck-help"><summary>Thưởng được tính thế nào?</summary><div>'
      + '<p><b>Thưởng = % vai trò × NMV × tổng hệ số.</b> % vai trò: Host '+n(c.pct_host)+'%, Trợ live '+n(c.pct_tro)+'%.</p>'
      + '<p>Tổng hệ số cộng các phần: <b>GMV/h</b> so với mốc (đạt 100% được '+n(c.heso_gmvh)+', tối đa '+n(c.tran_gmvh)+') + <b>Mốc tháng</b> (đạt 100% được '+n(c.heso_nmv)+', tối đa '+n(c.tran_nmv)+') + <b>Điểm phòng live</b> (tối đa '+n(c.tran_diem)+') + <b>Giờ live</b> so với giờ mục tiêu ('+(Number(c.heso_gio)>0?'đạt 100% được '+n(c.heso_gio)+', tối đa '+n(c.tran_gio):'chưa tính, vì hệ số đang là 0')+').</p>'
      + '<p><b>Rank:</b> chọn rank thì mốc lấy theo bộ rank và Mốc tháng so với <b>GMV</b>. Để "Nhập tay" thì Mốc tháng so với <b>NMV</b> (đã trừ VAT và hoàn huỷ).</p>'
      + '<p><b>GMV tối thiểu:</b> tổng GMV tháng thấp hơn số này thì không có thưởng.</p></div></details>';
  }

  /* ---- khung chung ---- */
  /** Vẽ lại mục đang mở. force=false: không vẽ lại khi người dùng đang gõ dở. */
  function renderCfgKenh(force){
    var box = $('payView-config'); if(!box || !state.payCfg) return;
    var ae = document.activeElement;
    if(!force && ae && box.contains(ae) && /INPUT|SELECT/.test(ae.tagName)) return;
    ckApplyBar_();
    if(CK.pane==='kenh') renderCkKenh_(); else if(CK.pane==='nv') renderCkNv_(); else if(CK.pane==='rank') renderCkRank_();
    ckSaveBar_();
    if(ckCfg_().locked) Array.prototype.forEach.call(box.querySelectorAll('#ckPane-kenh .ck-row input, #ckPane-kenh .ck-row select, #ckPane-kenh .ck-row button, #ckPane-kenh .ck-add *, #ckPane-kenh .ck-warn button, #ckPane-nv .ck-row input, #ckPane-nv .ck-row select, #ckPane-nv .ck-row button, #ckPane-nv .ck-slots *, #ckPane-rank button'), function(x){ x.disabled = true; });
  }
  function ckApplyBar_(){
    var el = $('ckApply'); if(!el) return;
    var on = ['kenh','nv','rank'].indexOf(CK.pane)>=0; el.style.display = on ? '' : 'none'; if(!on) return;
    var m = ckMonth_(), lock = ckCfg_().locked;
    el.className = 'ck-apply'+(lock?' ck-locked':'');
    el.innerHTML = '<label for="ckMonth">Áp dụng từ tháng</label><input type="month" id="ckMonth" value="'+esc(m)+'">'
      + '<span>'+(lock ? '🔒 Tháng '+ckMonthVN_(m)+' đã chốt lương nên chỉ xem được. Chọn tháng chưa chốt để sửa.'
        : 'Mốc, rank, gộp kênh và giờ đặc biệt lưu ở đây có hiệu lực <b>từ '+ckMonthVN_(m)+' trở đi</b>, các tháng trước giữ nguyên. Riêng đơn giá giờ dùng chung cho mọi tháng chưa chốt.')+'</span>';
    $('ckMonth').onchange = function(){
      if(!this.value || this.value===ckMonth_()) return;
      if(ckDirtyRows_()){ toast('Lưu hoặc bỏ thay đổi trước khi đổi tháng.', true); this.value = ckMonth_(); return; }
      CK.month = this.value; CK.extra = []; CK.assign = null; CK.rankEdit = null; overlay(true); loadPayrollConfig(function(){ overlay(false); renderCfgKenh(true); });
    };
  }
  /** Các mục trong Cấu hình. Công thức chung và Ngày lễ chỉ Owner. */
  function setCkPane(p){
    CK.pane = p;
    ['kenh','nv','rank','chung','le'].forEach(function(x){ if($('ckPane-'+x)) $('ckPane-'+x).style.display = x===p ? '' : 'none'; });
    Array.prototype.forEach.call(document.querySelectorAll('.ck-tab'), function(b){
      var x = b.getAttribute('data-pane'); b.classList.toggle('active', x===p); b.style.display = ((x==='chung'||x==='le') && !ckOwner_()) ? 'none' : '';
    });
    renderCfgKenh(true);
  }
  /** Gắn sự kiện cho các dòng mốc nằm trong root; rows là danh sách ứng với data-i. */
  function ckBindRows_(root, rows){
    var each = function(sel, fn){ Array.prototype.forEach.call(root.querySelectorAll(sel), fn); };
    var rowOf = function(x){ return rows[Number(x.closest('.ck-row').getAttribute('data-i'))]; };
    each('.ck-in', function(i){
      i.addEventListener('input', function(){
        var r = rowOf(i), f = i.getAttribute('data-f'); ckSet_(r, f, unfmtNum(i.value));
        var k = ckKey_(r,f), row = i.closest('.ck-row'); i.classList.toggle('ck-dirty', !!CK.draft[k]);
        var s = row.querySelector('.ck-reach[data-r="'+f+'"]'); if(s) s.innerHTML = ckReachHTML_(r,f);
        if(f==='rate') each('.ck-in[data-f="rate"]', function(o){ if(o!==i && ckKey_(rowOf(o),'rate')===k){ o.value = i.value; o.classList.toggle('ck-dirty', !!CK.draft[k]); } });
        row.querySelector('.ck-missbox').innerHTML = ckMissHTML_(r);
        ckSaveBar_();
      });
      i.addEventListener('keydown', function(e){ // Enter: xuống ô cùng cột
        if(e.key!=='Enter') return; e.preventDefault();
        var a = Array.prototype.slice.call(root.querySelectorAll('.ck-in[data-f="'+i.getAttribute('data-f')+'"]:not([disabled])')), n = a[a.indexOf(i)+1]; if(n){ n.focus(); n.select(); }
      });
    });
    each('.ck-rank', function(s){ s.onchange = function(){ ckSet_(rowOf(s), 'rank', s.value); renderCfgKenh(true); }; });
    each('.ck-scope:not(.ck-togop)', function(b){ b.onclick = function(){ ckToggleScope_(rowOf(b)); }; });
    each('.ck-togop', function(b){ b.onclick = function(){ CK.nvQ = rowOf(b).name; CK.nvChan = ''; CK.nvF = ''; setCkPane('nv'); }; });
  }
  var CK_HEAD = '<span>Đơn giá giờ (đ)</span><span>Rank</span><span>Mốc GMV/h</span><span>Mốc tháng</span><span>Giờ mục tiêu</span><span>GMV tối thiểu</span>';

  /* ---- mục 1: theo kênh ---- */
  function renderCkKenh_(){
    var el = $('cfgKenh'), month = ckMonth_(), all = ckChans_(), info = {};
    all.forEach(function(c){
      var rows = ckRows_(c, month);
      info[c] = { rows:rows, active:rows.filter(function(r){ return r.shifts>0; }).length, miss:rows.filter(function(r){ return r.miss.length; }).length, moc:ckHasMoc_(c) };
    });
    var main = all.filter(function(c){ return info[c].active || info[c].moc; }), other = all.filter(function(c){ return main.indexOf(c)<0; });
    if(all.indexOf(CK.chan)<0) CK.chan = main.slice().sort(function(a,b){ return info[b].miss-info[a].miss; })[0] || all[0] || '';
    if(!CK.chan){ el.innerHTML = '<div class="cfg-empty">Tài khoản của bạn chưa được gán kênh nào.</div>'; return; }

    var q = ckL_(CK.q), rows = [];
    var need = [], ok = [], idle = [], needN = 0, ppl = { ok:{}, idle:{} };
    CK.rows = rows = [];
    ckGroups_(q ? main.reduce(function(s,c){ return s.concat(info[c].rows.filter(function(r){ return ckL_(r.name).indexOf(q)>=0; })); }, []) : info[CK.chan].rows, !!q).forEach(function(g){
      var h = '<div class="ck-grp">'+g.rows.map(function(r){ rows.push(r); return ckRowHTML_(r, rows.length-1, !!q); }).join('')+'</div>';
      if(g.miss || g.added){ need.push(h); needN += g.miss; } else if(g.shifts>0){ ok.push(h); ppl.ok[ckL_(g.name)] = 1; } else { idle.push(h); ppl.idle[ckL_(g.name)] = 1; }
    });

    var canFill = function(r){ var g = ckGoal_(r); return r.hours>0 && !ckNv_(r.name).gop && !g.rank && !(g.g>0 && g.n>0) && !!ckSuggest_(r.chan,r.role); };
    var fillable = q ? [] : rows.filter(canFill);
    var sug = q ? '' : ['Host','Tro'].map(function(role){ var s = ckSuggest_(CK.chan,role); return s ? ckRoleName_(role)+': <b>'+fmtShort(s.g)+'</b> / <b>'+fmtShort(s.n)+'</b> ('+s.c+'/'+s.total+' người)' : ''; }).filter(Boolean).join(' · ');
    var st = el.querySelector('.ck-scroll'), top = st ? st.scrollTop : 0;

    el.innerHTML = '<div class="ck-chans" role="group" aria-label="Chọn kênh">'+main.map(function(c){
          var n = info[c].miss;
          return '<button type="button" class="ck-chan'+(c===CK.chan && !q?' on':'')+'" data-c="'+esc(c)+'">'+esc(c)+(n?' <span class="ck-badge" title="'+n+' dòng thiếu cấu hình">'+n+'</span>':'')+'</button>';
        }).join('')
        + (other.length?'<select id="ckOther" aria-label="Kênh khác"><option value="">Kênh khác…</option>'+other.map(function(c){ return '<option'+(c===CK.chan?' selected':'')+' value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('')+'</select>':'')
      + '</div>'
      + '<div class="cfg-filterbar"><input type="text" id="ckSearch" class="list-search" placeholder="🔍 Tìm nhân viên ở mọi kênh…" autocomplete="off" value="'+esc(CK.q)+'"></div>'
      + ckNote_()
      + (!q && !info[CK.chan].moc && info[CK.chan].active ? '<div class="ck-info">Kênh này chưa đặt mốc thưởng cho ai. Nếu kênh không thưởng theo mốc thì để nguyên.</div>' : '')
      + (fillable.length ? '<div class="ck-info ck-warn"><span><b>'+fillable.length+' dòng chưa có đủ mốc.</b> Chọn rank, nhập tay, hoặc dùng mốc phổ biến nhất ở kênh (GMV/h / NMV): '+sug+'</span><button type="button" class="btn-mini" id="ckFill">Điền mốc này cho '+fillable.length+' dòng</button></div>' : '')
      + '<div class="ck-bulk" id="ckBulk" style="display:none"></div>'
      + '<div class="ck-scroll"><div class="ck-row ck-head"><label class="ck-chk"><input type="checkbox" id="ckAll" aria-label="Chọn tất cả"></label><span>Nhân viên</span>'+CK_HEAD+'</div>'
        + (need.length?'<div class="ck-sec ck-sec-bad">Cần bổ sung'+(needN?' ('+needN+' dòng thiếu)':'')+'</div>'+need.join(''):'')
        + (ok.length?'<div class="ck-sec">'+(info[CK.chan].moc||q?'Đã đủ':'Đang live')+' ('+Object.keys(ppl.ok).length+' người)</div>'+ok.join(''):'')
        + (idle.length?'<button type="button" class="ck-sec ck-idle" id="ckIdle">'+(CK.idle||q?'▾':'▸')+' Đã có mốc, tháng này không live ('+Object.keys(ppl.idle).length+' người)</button>'+(CK.idle||q?idle.join(''):''):'')
        + (!rows.length?'<div class="cfg-empty" style="padding:18px 10px;">'+(q?'Không tìm thấy nhân viên này.':'Chưa có ai live ở kênh này trong tháng. Thêm người ở dưới để đặt mốc trước.')+'</div>':'')
      + '</div>'
      + (q?'':'<div class="ck-add"><span>Người mới, chưa có ca ở <b>'+esc(CK.chan)+'</b>:</span><input list="ckNames" id="ckAddName" placeholder="Tên nhân viên" aria-label="Tên nhân viên"><datalist id="ckNames">'+ckStaff_().map(function(n){ return '<option value="'+esc(n)+'">'; }).join('')+'</datalist>'
        + '<select id="ckAddRole" aria-label="Vai trò"><option value="Host">Host</option><option value="Tro">Trợ live</option></select><button type="button" class="btn-ghost" id="ckAddBtn">Thêm vào bảng</button></div>');
    st = el.querySelector('.ck-scroll'); if(st) st.scrollTop = top;

    var each = function(sel, fn){ Array.prototype.forEach.call(el.querySelectorAll(sel), fn); };
    var rowOf = function(x){ return CK.rows[Number(x.closest('.ck-row').getAttribute('data-i'))]; };
    ckBindRows_(el, CK.rows);
    each('.ck-chan', function(b){ b.onclick = function(){ CK.chan = b.getAttribute('data-c'); CK.q = ''; CK.sel = {}; renderCfgKenh(true); }; });
    if($('ckOther')) $('ckOther').onchange = function(){ if(this.value){ CK.chan = this.value; CK.q = ''; CK.sel = {}; renderCfgKenh(true); } };
    ckSearchBox_('ckSearch', 'q');
    if($('ckIdle')) $('ckIdle').onclick = function(){ CK.idle = !CK.idle; renderCfgKenh(true); };
    if($('ckFill')) $('ckFill').onclick = function(){
      var n = 0;
      CK.rows.filter(canFill).forEach(function(r){ var s = ckSuggest_(r.chan, r.role); if(!(ckVal_(r,'g')>0)) ckSet_(r,'g',s.g); if(!(ckVal_(r,'n')>0)) ckSet_(r,'n',s.n); n++; });
      renderCfgKenh(true); toast('Đã điền '+n+' dòng. Kiểm tra lại rồi bấm Lưu.');
    };
    $('ckAll').onchange = function(){ var on = this.checked; CK.sel = {}; if(on) each('.ck-row[data-i]', function(x){ CK.sel[ckSelKey_(CK.rows[Number(x.getAttribute('data-i'))])] = 1; }); each('.ck-sel', function(c){ c.checked = on; }); ckBulkBar_(); };
    each('.ck-sel', function(c){ c.onchange = function(){ var k = ckSelKey_(rowOf(c)); if(c.checked) CK.sel[k] = 1; else delete CK.sel[k]; ckBulkBar_(); }; });
    if($('ckAddBtn')) $('ckAddBtn').onclick = function(){
      var v = ckL_($('ckAddName').value), name = ckStaff_().filter(function(n){ return ckL_(n)===v; })[0], role = $('ckAddRole').value;
      if(!name){ toast('Chọn tên có trong danh sách nhân sự.', true); return; }
      if(CK.rows.some(function(r){ return ckL_(r.name)===v && r.role===role; })){ toast(name+' ('+ckRoleName_(role)+') đã có trong bảng.'); CK.idle = true; renderCfgKenh(true); return; }
      CK.extra.push({ name:name, chan:CK.chan, role:role }); renderCfgKenh(true);
    };
    ckBulkBar_();
  }
  function ckSearchBox_(id, key){
    $(id).oninput = function(){
      CK[key] = this.value; clearTimeout(CK.t);
      CK.t = setTimeout(function(){ renderCfgKenh(true); var s = $(id); if(s){ s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 200);
    };
  }
  function ckStaff_(){
    var sc = ckCfg_().scopeNames;
    return (state.staffFull||[]).filter(function(s){ return !sc || sc.indexOf(s.name.toLowerCase())>=0; }).map(function(s){ return s.name; });
  }
  function ckToggleScope_(r){
    var rate = ckRate_(r.name, r.chan), k = ckL_(r.name)+'|'+r.chan;
    var drop = function(scope){ ['Host','Tro'].forEach(function(ro){ delete CK.draft[['gio',ckL_(r.name),scope,ro].join('|')]; }); };
    if(!rate.scope){ // chung -> riêng: chép giá hiện tại sang, chờ lưu
      var cur = { Host:rate.host, Tro:rate.tro };
      drop(''); CK.sep[k] = 1;
      ['Host','Tro'].forEach(function(ro){ CK.draft[['gio',ckL_(r.name),r.chan,ro].join('|')] = { v:cur[ro], name:r.name, chan:r.chan, role:ro, f:'rate', scope:r.chan }; });
      renderCfgKenh(true); return;
    }
    if(!rate.saved){ delete CK.sep[k]; drop(r.chan); renderCfgKenh(true); return; }
    confirmDialog('Bỏ giá riêng của '+r.name+' ở kênh '+r.chan+'?\nNhân viên sẽ dùng lại giá chung.', function(){
      overlay(true);
      google.script.run.withSuccessHandler(function(res){
        overlay(false); if(authGate(res)) return;
        if(!res||!res.success){ toast((res&&res.error)||'Không bỏ được giá riêng.', true); return; }
        state.payCfg.hourly = state.payCfg.hourly.filter(function(h){ return !(ckL_(h.name)===ckL_(r.name) && ckL_(h.channel)===ckL_(r.chan)); });
        delete CK.sep[k]; drop(r.chan); invalidatePayCache(); toast('Đã dùng lại giá chung.'); renderCfgKenh(true);
      }).withFailureHandler(onFailure).deleteLuongGio(AUTH.token, r.name, r.chan);
    }, { okText:'Bỏ giá riêng' });
  }
  function ckBulkBar_(){
    var b = $('ckBulk'); if(!b) return;
    var rows = CK.rows.filter(function(r){ return CK.sel[ckSelKey_(r)]; });
    b.style.display = rows.length ? '' : 'none'; if(!rows.length) return;
    if(!b.innerHTML){
      var f1 = function(id, ph){ return '<input type="text" inputmode="numeric" class="numfmt" id="'+id+'" placeholder="'+ph+'" aria-label="'+ph+'">'; };
      b.innerHTML = '<b id="ckBulkN"></b><select id="ckBK" aria-label="Rank"><option value="-">Rank: giữ nguyên</option><option value="">Nhập tay</option>'
        + (ckCfg_().ranks||[]).map(function(x){ return '<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>'; }).join('')+'</select>'
        + f1('ckBR','Đơn giá giờ')+f1('ckBG','Mốc GMV/h')+f1('ckBN','Mốc NMV tháng')+f1('ckBH','Giờ mục tiêu')+f1('ckBM','GMV tối thiểu')
        + '<button type="button" class="btn-mini" id="ckBGo">Điền vào các dòng đã chọn</button><span class="ck-sub">Ô để trống sẽ giữ nguyên.</span>';
    }
    $('ckBulkN').textContent = 'Đã chọn '+rows.length+' dòng';
    $('ckBGo').onclick = function(){
      var f = { rate:$('ckBR').value, g:$('ckBG').value, n:$('ckBN').value, h:$('ckBH').value, m:$('ckBM').value }, any = false, rid = $('ckBK').value, rk = ckRank_(rid), skip = 0;
      if(rid!=='-'){ any = true; rows.forEach(function(r){ if(ckNv_(r.name).gop) return; if(rk && rk.role && rk.role!==r.role){ skip++; return; } ckSet_(r,'rank',rid); }); }
      Object.keys(f).forEach(function(k){ if(f[k]==='') return; any = true; rows.forEach(function(r){ if(k!=='rate' && ckNv_(r.name).gop) return; ckSet_(r, k, unfmtNum(f[k])); }); });
      if(!any){ toast('Chọn rank hoặc nhập ít nhất 1 giá trị cần điền.', true); return; }
      if(skip) toast('Bỏ qua '+skip+' dòng khác vị trí với rank '+rk.name+'.', true);
      CK.sel = {}; renderCfgKenh(true);
    };
  }

  /* ---- mục 2: gộp kênh + giờ đặc biệt ---- */
  function ckMin_(t){ var p = String(t||'').split(':'); return (Number(p[0])||0)*60 + (Number(p[1])||0); }
  function ckSlotLabel_(s){ return s.name+' +'+ckNum_(s.add)+'h'; }
  /** Số giờ được cộng nếu gắn khung này (cùng cách tính với máy chủ: làm một phần thì cộng theo tỷ lệ). */
  function ckSlotHours_(shifts, sl){
    var a = ckMin_(sl.from), b = ckMin_(sl.to), seen = {}, n = 0; if(b<=a) b += 1440;
    shifts.forEach(function(r){
      var day = Math.round(Date.parse(String(r.date).slice(0,10)+'T00:00:00Z')/60000), s = ckMin_(r.start), e = ckMin_(r.end); if(e<s) e += 1440;
      [-1440,0,1440].forEach(function(o){ for(var t=Math.max(s,a+o); t<Math.min(e,b+o); t++) if(!seen[day+t]){ seen[day+t] = 1; n++; } });
    });
    return n/(b-a)*sl.add;
  }
  function renderCkNv_(){
    var el = $('cfgNv'), month = ckMonth_(), slots = ckCfg_().slots||[], own = ckOwner_(), people = {};
    (state.records||[]).forEach(function(r){
      if(r.open || !r.name || String(r.date).slice(0,7)!==month) return;
      var k = ckL_(r.name), p = people[k] || (people[k] = { name:r.name, chans:{}, h:{Host:0,Tro:0}, shifts:[] });
      p.chans[r.channel] = (p.chans[r.channel]||0) + (Number(r.hours)||0); p.h[ckRole_(r.position)] += Number(r.hours)||0; p.shifts.push(r);
    });
    (ckCfg_().nv||[]).forEach(function(n){ if((n.gop || n.slots.length) && !people[ckL_(n.name)]) people[ckL_(n.name)] = { name:n.name, chans:{}, h:{Host:0,Tro:0}, shifts:[] }; });
    var q = ckL_(CK.nvQ), allRows = ckRows_('*', month), rows = [], total = 0;
    var list = Object.keys(people).map(function(k){ return people[k]; }).filter(function(p){
      var nv = ckNv_(p.name), n = Object.keys(p.chans).length;
      return (!q || ckL_(p.name).indexOf(q)>=0) && (!CK.nvChan || p.chans[CK.nvChan]!=null) && (!CK.nvF || (CK.nvF==='multi' ? n>1 : CK.nvF==='gop' ? nv.gop : nv.slots.length));
    }).sort(function(a,b){ return a.name.localeCompare(b.name,'vi'); });
    var html = list.map(function(p){
      var nv = ckNv_(p.name), d = !!CK.nv[ckL_(p.name)], chans = Object.keys(p.chans).sort(function(a,b){ return p.chans[b]-p.chans[a]; });
      var sub = [p.h.Host?'Host '+ckNum_(p.h.Host)+'h':'', p.h.Tro?'Trợ live '+ckNum_(p.h.Tro)+'h':''].filter(Boolean).join(' · ') || 'chưa live tháng này';
      var plus = 0;
      var chips = slots.map(function(s){ var on = nv.slots.indexOf(s.id)>=0, h = ckSlotHours_(p.shifts, s); if(on) plus += h;
        return '<button type="button" class="ck-chip'+(on?' on':'')+'" data-s="'+esc(s.id)+'" aria-pressed="'+on+'" title="Tháng này làm trong khung: được cộng '+ckNum_(h)+' giờ nếu gắn">'+(on?'✓ ':'')+esc(s.name)+(h?' <span>'+ckNum_(h)+'h</span>':'')+'</button>'; }).join('');
      total += plus;
      var out = '<div class="ck-row nv-row'+(d?' nv-dirty':'')+'" data-n="'+esc(p.name)+'"><label class="ck-chk"><input type="checkbox" class="nv-sel"'+(CK.nvSel[ckL_(p.name)]?' checked':'')+' aria-label="Chọn '+esc(p.name)+'"></label>'
        + '<div class="ck-who"><b>'+esc(p.name)+'</b>'+(d?' <span class="ck-miss ck-filled" style="display:inline">chưa lưu</span>':'')+'<div class="ck-sub">'+sub+(chans.length?' · '+chans.map(esc).join(', '):'')+'</div></div>'
        + '<div class="ck-cell" data-l="Cách tính thưởng">'+(own ? '<div class="ck-seg"><button type="button" class="nv-gop'+(nv.gop?'':' on')+'" data-g="0" aria-pressed="'+!nv.gop+'">Theo kênh</button><button type="button" class="nv-gop'+(nv.gop?' on':'')+'" data-g="1" aria-pressed="'+nv.gop+'">Gộp kênh</button></div>' : '<span class="ck-ro">'+(nv.gop?'Gộp mọi kênh':'Theo từng kênh')+'</span>')+'</div>'
        + '<div class="ck-cell" data-l="Giờ đặc biệt"><div class="ck-chips">'+(chips||'<span class="ck-sub">Chưa có khung giờ nào.</span>')+'</div>'+(plus?'<span class="ck-sub">Tháng này được cộng <b>'+ckNum_(plus)+' giờ</b> lương</span>':'')+'</div></div>';
      if(nv.gop && own) allRows.filter(function(r){ return ckL_(r.name)===ckL_(p.name); }).forEach(function(r){ rows.push(r); out += ckRowHTML_(r, rows.length-1, false); });
      return out;
    }).join('');
    var st = el.querySelector('.ck-scroll'), top = st ? st.scrollTop : 0;
    el.innerHTML = '<p class="hint" style="margin:0 0 10px;">'
        + '<b>Gộp kênh:</b> cộng GMV và giờ của mọi kênh lại rồi so với một mốc riêng của nhân sự (Host và Trợ live tính riêng). <b>Giờ đặc biệt:</b> làm trọn khung thì được cộng đủ số giờ của khung vào lương giờ, làm một phần thì cộng theo tỷ lệ.'+(own?'':' Bật/tắt gộp kênh do Owner thực hiện.')+'</p>'
      + '<details class="ck-help ck-slots"'+(CK.slotOpen?' open':'')+'><summary>Khung giờ đặc biệt: '+(slots.map(function(s){ return esc(ckSlotLabel_(s)); }).join(' · ')||'chưa có')+(own?' (bấm để sửa)':'')+'</summary>'
        + (own ? '<div>'+slots.concat([{ id:'', name:'', from:'', to:'', add:1 }]).map(function(s){
            return '<div class="ck-slot" data-id="'+esc(s.id)+'"><input class="sl-n" placeholder="'+(s.id?'Tên khung':'Thêm khung mới: tên')+'" aria-label="Tên khung" value="'+esc(s.name)+'"><label>từ <input type="time" class="sl-f" value="'+esc(s.from)+'"></label><label>đến <input type="time" class="sl-t" value="'+esc(s.to==='24:00'?'00:00':s.to)+'"></label><label>cộng <input type="number" class="sl-a" min="0.25" max="5" step="0.25" value="'+s.add+'"> giờ</label>'
              + '<button type="button" class="btn-mini sl-save">'+(s.id?'Lưu':'Thêm')+'</button>'+(s.id?'<button type="button" class="ck-scope sl-del">Xoá</button>':'')+'</div>'; }).join('')+'</div>' : '')
      + '</details>'
      + '<div class="cfg-filterbar"><input type="text" id="nvSearch" class="list-search" placeholder="🔍 Tìm nhân sự…" autocomplete="off" value="'+esc(CK.nvQ)+'">'
        + '<select id="nvChan" aria-label="Lọc kênh"><option value="">Tất cả kênh</option>'+ckChans_().map(function(c){ return '<option'+(c===CK.nvChan?' selected':'')+' value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('')+'</select>'
        + '<select id="nvF" aria-label="Lọc nhân sự">'+[['','Mọi nhân sự'],['multi','Live từ 2 kênh'],['gop','Đang gộp kênh'],['slot','Có giờ đặc biệt']].map(function(o){ return '<option value="'+o[0]+'"'+(o[0]===CK.nvF?' selected':'')+'>'+o[1]+'</option>'; }).join('')+'</select></div>'
      + '<div class="ck-bulk" id="nvBulk" style="display:none"></div>'
      + '<div class="ck-scroll"><div class="ck-row nv-row ck-head"><label class="ck-chk"><input type="checkbox" id="nvAll" aria-label="Chọn tất cả"></label><span>Nhân sự ('+list.length+')</span><span>Cách tính thưởng</span><span>Giờ đặc biệt (bấm để gắn)</span></div>'
        + (html || '<div class="cfg-empty" style="padding:18px 10px;">Không có nhân sự phù hợp.</div>')+'</div>'
      + (total ? '<p class="ck-sub" style="margin-top:8px;">Tổng giờ cộng thêm của danh sách trên trong tháng '+ckMonthVN_(month)+': <b>'+ckNum_(total)+' giờ</b>.</p>' : '');
    st = el.querySelector('.ck-scroll'); if(st) st.scrollTop = top;

    var each = function(sel, fn){ Array.prototype.forEach.call(el.querySelectorAll(sel), fn); };
    var nameOf = function(x){ return x.closest('.nv-row').getAttribute('data-n'); };
    ckBindRows_(el, rows);
    ckSearchBox_('nvSearch', 'nvQ');
    $('nvChan').onchange = function(){ CK.nvChan = this.value; renderCfgKenh(true); };
    $('nvF').onchange = function(){ CK.nvF = this.value; renderCfgKenh(true); };
    each('.nv-gop', function(b){ b.onclick = function(){ ckNvSet_(nameOf(b), { gop:b.getAttribute('data-g')==='1' }); renderCfgKenh(true); }; });
    each('.ck-chip[data-s]', function(b){ b.onclick = function(){
      var n = nameOf(b), id = b.getAttribute('data-s'), s = ckNv_(n).slots; ckNvSet_(n, { slots:s.indexOf(id)>=0 ? s.filter(function(x){ return x!==id; }) : s.concat([id]) }); renderCfgKenh(true);
    }; });
    each('.nv-sel', function(c){ c.onchange = function(){ var k = ckL_(nameOf(c)); if(c.checked) CK.nvSel[k] = nameOf(c); else delete CK.nvSel[k]; ckNvBulk_(); }; });
    $('nvAll').onchange = function(){ var on = this.checked; CK.nvSel = {}; if(on) list.forEach(function(p){ CK.nvSel[ckL_(p.name)] = p.name; }); each('.nv-sel', function(c){ c.checked = on; }); ckNvBulk_(); };
    var det = el.querySelector('.ck-slots'); if(det) det.ontoggle = function(){ CK.slotOpen = det.open; };
    each('.sl-save', function(b){ b.onclick = function(){
      var r = b.closest('.ck-slot'), v = function(c){ return r.querySelector(c).value; };
      ckSimple_('saveGioDacBiet', { id:r.getAttribute('data-id'), name:v('.sl-n'), from:v('.sl-f'), to:v('.sl-t'), add:Number(v('.sl-a')) }, 'Đã lưu khung giờ.');
    }; });
    each('.sl-del', function(b){ b.onclick = function(){ var id = b.closest('.ck-slot').getAttribute('data-id'); confirmDialog('Xoá khung giờ này?', function(){ ckSimple_('deleteGioDacBiet', id, 'Đã xoá khung giờ.'); }, { danger:true, okText:'Xoá' }); }; });
    ckNvBulk_();
  }
  function ckNvBulk_(){
    var b = $('nvBulk'); if(!b) return;
    var names = Object.keys(CK.nvSel).map(function(k){ return CK.nvSel[k]; }), slots = ckCfg_().slots||[];
    b.style.display = names.length ? '' : 'none'; if(!names.length) return;
    b.innerHTML = '<b>Đã chọn '+names.length+' người</b>'
      + (ckOwner_() ? '<button type="button" class="btn-mini" data-a="gop1">Bật gộp kênh</button><button type="button" class="btn-mini" data-a="gop0">Tính theo kênh</button>' : '')
      + (slots.length ? '<span class="ck-bsep">Giờ đặc biệt:</span>'+slots.map(function(s){ return '<label class="ck-bchk"><input type="checkbox" class="nv-bs" value="'+esc(s.id)+'" checked> '+esc(s.name)+'</label>'; }).join('')
        + '<button type="button" class="btn-mini" data-a="add">Gắn</button><button type="button" class="btn-mini" data-a="del">Bỏ gắn</button>' : '');
    Array.prototype.forEach.call(b.querySelectorAll('[data-a]'), function(x){ x.onclick = function(){
      var a = x.getAttribute('data-a'), ids = Array.prototype.map.call(b.querySelectorAll('.nv-bs:checked'), function(c){ return c.value; });
      if((a==='add'||a==='del') && !ids.length){ toast('Chọn ít nhất 1 khung giờ.', true); return; }
      names.forEach(function(n){
        if(a==='gop1' || a==='gop0'){ ckNvSet_(n, { gop:a==='gop1' }); return; }
        var rest = ckNv_(n).slots.filter(function(s){ return ids.indexOf(s)<0; }); ckNvSet_(n, { slots:a==='add' ? rest.concat(ids) : rest });
      });
      CK.nvSel = {}; renderCfgKenh(true); toast('Đã áp dụng cho '+names.length+' người. Bấm Lưu để hoàn tất.');
    }; });
  }
  /** Gọi máy chủ cho 1 thao tác lưu ngay (rank, khung giờ) rồi tải lại cấu hình. */
  function ckSimple_(fn, arg, msg){
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false); if(authGate(res)) return;
      if(!res||!res.success){ toast((res&&res.error)||'Không lưu được.', true); return; }
      CK.rankEdit = null; invalidatePayCache(); toast(msg); loadPayrollConfig(function(){ renderCfgKenh(true); });
    }).withFailureHandler(onFailure)[fn](AUTH.token, ckMonth_(), arg);
  }

  /* ---- mục 3: bộ rank ---- */
  function renderCkRank_(){
    var el = $('cfgRank'), own = ckOwner_(), ranks = ckCfg_().ranks||[], use = {};
    (ckCfg_().moc||[]).forEach(function(m){ if(m.rankId && (m.channel==='*') === ckNvSaved_(m.name).gop) use[m.rankId] = (use[m.rankId]||0)+1; });
    var F = [['mocGmv','GMV tháng','đ'],['mocGmvh','GMV / giờ','đ'],['gio','Giờ live thực tế','giờ'],['diem','Điểm phòng live',''],['minGmv','GMV tối thiểu để có thưởng','đ']];
    var form = function(r){
      return '<div class="ck-rcard ck-redit" data-id="'+esc(r.id||'')+'"><div class="ck-rf"><label>Tên rank<input class="rk-name" value="'+esc(r.name||'')+'" placeholder="VD: Host S"></label>'
        + '<label>Vị trí<select class="rk-role"><option value="Host"'+(r.role==='Host'?' selected':'')+'>Host live</option><option value="Tro"'+(r.role==='Tro'?' selected':'')+'>Trợ live</option><option value=""'+(r.id&&!r.role?' selected':'')+'>Dùng cho cả hai</option></select></label>'
        + '<label class="ck-rwide">Mô tả<input class="rk-desc" value="'+esc(r.desc||'')+'" placeholder="VD: Chuyên nghiệp"></label>'
        + F.map(function(f){ var dec = f[0]==='diem'||f[0]==='gio'; return '<label>'+f[1]+'<input class="rk-v'+(dec?'" type="number" min="0" step="0.1"':' numfmt" inputmode="numeric"')+' data-k="'+f[0]+'" value="'+(r[f[0]]?(dec?r[f[0]]:fmtThousand(r[f[0]])):'')+'" placeholder="'+(f[0]==='minGmv'?'Không áp dụng':'0')+'"></label>'; }).join('')
        + '</div><div class="ck-rbtn"><button type="button" class="btn-mini rk-save">Lưu rank</button><button type="button" class="btn-ghost rk-cancel">Huỷ</button></div></div>';
    };
    var card = function(r){
      if(own && CK.rankEdit===r.id) return form(r);
      return '<div class="ck-rcard" data-id="'+esc(r.id)+'"><h3>'+esc(r.name)+' <span class="pill '+(r.role==='Host'?'host':'la')+'">'+(r.role?ckRoleName_(r.role):'Host + Trợ live')+'</span></h3><div class="ck-sub">'+(esc(r.desc)||'&nbsp;')+'</div>'
        + F.map(function(f){ var v = r[f[0]]; if(f[0]==='minGmv' && !v) return ''; return '<div class="ck-rline"><span>'+f[1]+'</span><b>'+(v ? (f[0]==='diem'||f[0]==='gio' ? ckNum_(v) : fmtThousand(v)+' đ') : '—')+'</b></div>'; }).join('')
        + '<div class="ck-sub">'+(use[r.id]?'Đang gán cho '+use[r.id]+' dòng':'Chưa gán cho ai')+'</div>'
        + '<div class="ck-rbtn"><button type="button" class="btn-mini rk-assign">Gán nhân sự</button>'+(own?'<button type="button" class="btn-ghost rk-edit">Sửa mục tiêu</button><button type="button" class="ck-scope rk-del">Xoá</button>':'')+'</div></div>';
    };
    var as = CK.assign, asHTML = '';
    if(as && ckRank_(as.id)){
      var rk = ckRank_(as.id), chans = ckChans_(), month = ckMonth_();
      if(as.chan!=='*' && chans.indexOf(as.chan)<0) as.chan = chans.indexOf(CK.chan)>=0 ? CK.chan : (chans[0]||'');
      as.rows = ckRows_(as.chan, month).filter(function(r){ return (!rk.role || r.role===rk.role) && ckNv_(r.name).gop === (as.chan==='*'); });
      asHTML = '<div class="ck-assign" id="ckAssign"><div class="ck-top"><h3>Gán rank '+esc(rk.name)+'</h3><select id="asChan" aria-label="Kênh">'+(ckOwner_()?'<option value="*"'+(as.chan==='*'?' selected':'')+'>Người tính gộp kênh</option>':'')+chans.map(function(c){ return '<option'+(c===as.chan?' selected':'')+' value="'+esc(c)+'">'+esc(c)+'</option>'; }).join('')+'</select></div>'
        + '<div class="ck-aslist">'+(as.rows.map(function(r,i){ var cur = ckRank_(ckVal_(r,'rank')); return '<label><input type="checkbox" data-i="'+i+'"'+(cur&&cur.id===rk.id?' checked':'')+'><span><b>'+esc(r.name)+'</b> '+(rk.role?'':ckRoleName_(r.role)+' ')+'<small>'+(r.hours>0?ckNum_(r.hours)+'h · '+fmtShort(r.gmv/r.hours)+'/h · GMV '+fmtShort(r.gmv):'chưa live tháng này')+(cur?' · đang là '+esc(cur.name):'')+'</small></span></label>'; }).join('')
          || '<div class="cfg-empty">'+(as.chan==='*'?'Chưa có ai bật gộp kênh ở vị trí này. Bật ở mục Gộp kênh &amp; giờ đặc biệt.':'Không có nhân sự phù hợp ở kênh này.')+'</div>')+'</div>'
        + '<div class="ck-rbtn"><button type="button" class="btn-mini" id="asGo">Áp dụng</button><button type="button" class="btn-ghost" id="asNo">Đóng</button></div></div>';
    }
    el.innerHTML = '<p class="hint" style="margin:0 0 12px;">Gán rank thì nhân sự dùng mục tiêu của rank. Ai không gán rank thì nhập mốc tay ở mục <b>Mốc &amp; đơn giá theo kênh</b>. Sửa mục tiêu của rank là đổi cho mọi người đang gán rank đó.</p>'
      + asHTML
      + '<div class="ck-rgrid">'+ranks.map(card).join('')+(own ? (CK.rankEdit==='new' ? form({ role:'Host' }) : '<button type="button" class="ck-rcard ck-radd" id="rkNew">＋ Thêm rank</button>') : '')+'</div>';

    var each = function(sel, fn){ Array.prototype.forEach.call(el.querySelectorAll(sel), fn); }, idOf = function(x){ return x.closest('.ck-rcard').getAttribute('data-id'); };
    if($('rkNew')) $('rkNew').onclick = function(){ CK.rankEdit = 'new'; renderCfgKenh(true); el.querySelector('.rk-name').focus(); };
    each('.rk-edit', function(b){ b.onclick = function(){ CK.rankEdit = idOf(b); renderCfgKenh(true); }; });
    each('.rk-cancel', function(b){ b.onclick = function(){ CK.rankEdit = null; renderCfgKenh(true); }; });
    each('.rk-del', function(b){ b.onclick = function(){ var id = idOf(b); confirmDialog('Xoá rank "'+ckRank_(id).name+'"?', function(){ ckSimple_('deleteRank', id, 'Đã xoá rank.'); }, { danger:true, okText:'Xoá' }); }; });
    each('.rk-save', function(b){ b.onclick = function(){
      var c = b.closest('.ck-rcard'), it = { id:c.getAttribute('data-id'), name:c.querySelector('.rk-name').value.trim(), role:c.querySelector('.rk-role').value, desc:c.querySelector('.rk-desc').value.trim() };
      Array.prototype.forEach.call(c.querySelectorAll('.rk-v'), function(i){ it[i.getAttribute('data-k')] = i.type==='number' ? Number(i.value)||0 : unfmtNum(i.value); });
      if(!it.name){ toast('Nhập tên rank.', true); return; }
      if(!(it.mocGmv>0) || !(it.mocGmvh>0)){ toast('Nhập GMV tháng và GMV/giờ.', true); return; }
      var go = function(){ ckSimple_('saveRank', it, 'Đã lưu rank '+it.name+'.'); };
      if(use[it.id]) confirmDialog('Rank này đang gán cho '+use[it.id]+' dòng. Thưởng của họ từ tháng '+ckMonthVN_(ckMonth_())+' sẽ tính theo mục tiêu mới.', go, { okText:'Lưu' }); else go();
    }; });
    each('.rk-assign', function(b){ b.onclick = function(){ CK.assign = { id:idOf(b), chan:(CK.assign&&CK.assign.chan)||CK.chan }; renderCfgKenh(true); $('ckAssign').scrollIntoView({ block:'nearest' }); }; });
    if($('asChan')) $('asChan').onchange = function(){ CK.assign.chan = this.value; renderCfgKenh(true); };
    if($('asNo')) $('asNo').onclick = function(){ CK.assign = null; renderCfgKenh(true); };
    if($('asGo')) $('asGo').onclick = function(){
      var a = CK.assign, n = 0;
      Array.prototype.forEach.call(el.querySelectorAll('.ck-aslist input'), function(c){ var r = a.rows[Number(c.getAttribute('data-i'))], cur = ckVal_(r,'rank'); if(c.checked && cur!==a.id){ ckSet_(r,'rank',a.id); n++; } else if(!c.checked && cur===a.id){ ckSet_(r,'rank',''); n++; } });
      if(!n){ toast('Chưa có thay đổi nào.'); return; }
      renderCfgKenh(true); toast('Đã đổi rank cho '+n+' dòng. Bấm Lưu để hoàn tất.');
    };
  }

  /* ---- lưu ---- */
  function ckSaveBar_(){
    var b = $('ckSave'); if(!b) return;
    var n = ckDirtyRows_(), show = n && ['kenh','nv','rank'].indexOf(CK.pane)>=0; b.style.display = show ? '' : 'none'; document.body.classList.toggle('ck-has-draft', !!show); if(!show){ b.innerHTML = ''; return; }
    var chans = {}; Object.keys(CK.draft).forEach(function(k){ chans[CK.draft[k].chan==='*'?'Mốc gộp':CK.draft[k].chan] = 1; }); if(Object.keys(CK.nv).length) chans['Gộp kênh / giờ đặc biệt'] = 1;
    b.innerHTML = '<span><b>'+n+' thay đổi chưa lưu</b> · '+Object.keys(chans).map(esc).join(', ')+'</span><span class="ck-save-btns"><button type="button" class="btn-ghost" id="ckUndo">Bỏ thay đổi</button><button type="button" class="btn" id="ckSaveBtn">Lưu tất cả</button></span>';
    $('ckUndo').onclick = function(){ confirmDialog('Bỏ '+n+' thay đổi chưa lưu?', function(){ CK.draft = {}; CK.nv = {}; CK.sep = {}; renderCfgKenh(true); }, { danger:true, okText:'Bỏ thay đổi' }); };
    $('ckSaveBtn').onclick = ckSaveAll_;
  }
  function ckSaveAll_(){
    if(CK.saving) return;
    var jobs = {}, odd = [];
    Object.keys(CK.draft).forEach(function(k){
      var d = CK.draft[k], id = d.f==='rate' ? 'gio|'+ckL_(d.name)+'|'+d.scope : 'moc|'+ckL_(d.name)+'|'+d.chan+'|'+d.role;
      var j = jobs[id] || (jobs[id] = { type:d.f==='rate'?'gio':'moc', name:d.name, chan:d.f==='rate'?d.scope:d.chan, role:d.role, keys:[], set:{} });
      j.keys.push(k); j.set[d.f==='rate'?d.role:d.f] = d.v;
    });
    var list = Object.keys(jobs).map(function(id){
      var j = jobs[id], who = j.name+' ('+(j.chan==='*'?'gộp kênh':j.chan)+', '+ckRoleName_(j.role)+')';
      if(j.type==='gio'){ var c = ckRateRow_(j.name, j.chan) || (j.chan && ckRateRow_(j.name,'')) || {host:0,tro:0}; j.host = j.set.Host!=null?j.set.Host:Number(c.host)||0; j.tro = j.set.Tro!=null?j.set.Tro:Number(c.tro)||0; if(j.set.Host>1000000||j.set.Tro>1000000) odd.push(j.name+': đơn giá giờ trên 1 triệu'); }
      else {
        var m = ckMoc_(j.name,j.chan,j.role) || {}, v = function(f, old){ return j.set[f]!=null ? j.set[f] : old; };
        j.rank = v('rank', ckRank_(m.rankId)?m.rankId:''); j.g = v('g', Number(m.mocGmvh)||0); j.n = v('n', Number(m.mocNmv)||0); j.m = v('m', Number(m.minGmv)||0); j.h = v('h', Number(m.gio)||0);
        if(!j.rank){
          if(j.g>0 && j.n>0 && j.g>=j.n) odd.push(who+': mốc GMV/h không nhỏ hơn mốc tháng');
          else if((j.g>0) !== (j.n>0)) odd.push(who+': mới có '+(j.g>0?'mốc GMV/h, thiếu mốc NMV':'mốc NMV, thiếu mốc GMV/h'));
          if(j.h>400) odd.push(who+': giờ mục tiêu trên 400 giờ');
        }
      }
      return j;
    });
    var nv = Object.keys(CK.nv).map(function(k){ return CK.nv[k]; });
    if(nv.length) list.unshift({ type:'nv', items:nv });
    nv.forEach(function(x){
      if(!x.gop) return;
      var has = ['Host','Tro'].some(function(ro){ var r = { name:x.name, chan:'*', role:ro }, g = ckGoal_(r); return g.g>0 && g.n>0; });
      if(!has) odd.push(x.name+': bật gộp kênh nhưng chưa có mốc gộp, nên chỉ còn thưởng phần Điểm');
    });
    if(!list.length) return;
    if(odd.length){ confirmDialog('Có chỗ cần xem lại:\n• '+odd.slice(0,8).join('\n• ')+(odd.length>8?'\n… và '+(odd.length-8)+' dòng nữa':'')+'\n\nVẫn lưu?', function(){ ckRunSave_(list); }, { okText:'Vẫn lưu' }); return; }
    ckRunSave_(list);
  }
  function ckRunSave_(list){
    CK.saving = true; var i = 0, okN = 0, errs = [], month = ckMonth_();
    var btn = $('ckSaveBtn'); if(btn) btn.disabled = true;
    function done(){
      CK.saving = false; if(okN) invalidatePayCache(); renderCfgKenh(true);
      if(errs.length) toast('Đã lưu '+okN+', lỗi '+errs.length+': '+errs[0], true); else toast('Đã lưu '+okN+' thay đổi.');
    }
    function next(){
      if(i >= list.length){ done(); return; }
      var j = list[i++]; if(btn) btn.textContent = 'Đang lưu '+i+'/'+list.length+'…';
      var who = j.type==='nv' ? 'Gộp kênh / giờ đặc biệt' : j.name;
      var ok = function(res){
        if(authGate(res)){ CK.saving = false; return; }
        if(!res || !res.success){ errs.push(who+': '+((res&&res.error)||'không lưu được')); next(); return; }
        if(j.type==='nv'){
          state.payCfg.nv = (state.payCfg.nv||[]).filter(function(x){ return !j.items.some(function(y){ return ckL_(y.name)===ckL_(x.name); }); }).concat(j.items.map(function(x){ return { name:x.name, gop:x.gop, slots:x.slots }; }));
          j.items.forEach(function(x){ delete CK.nv[ckL_(x.name)]; }); okN += j.items.length; next(); return;
        }
        if(j.type==='gio'){ var h = ckRateRow_(j.name,j.chan); if(!h){ h = { name:j.name, channel:j.chan }; state.payCfg.hourly.push(h); } h.host = j.host; h.tro = j.tro; if(j.chan) delete CK.sep[ckL_(j.name)+'|'+j.chan]; }
        else { var m = ckMoc_(j.name,j.chan,j.role); if(!m){ m = { name:j.name, channel:j.chan, role:j.role }; state.payCfg.moc.push(m); } m.rankId = j.rank; m.mocGmvh = j.g; m.mocNmv = j.n; m.minGmv = j.m; m.gio = j.h; }
        j.keys.forEach(function(k){ delete CK.draft[k]; }); okN++; next();
      };
      var run = google.script.run.withSuccessHandler(ok).withFailureHandler(function(e){ errs.push(who+': '+((e&&e.message)||e)); next(); });
      if(j.type==='nv') run.saveNvThuong(AUTH.token, month, j.items.map(function(x){ return ckOwner_() ? { name:x.name, gop:x.gop, slots:x.slots } : { name:x.name, slots:x.slots }; }));
      else if(j.type==='gio') run.saveLuongGio(AUTH.token, j.name, j.chan, j.host, j.tro);
      else run.saveThuongMoc(AUTH.token, j.name, j.chan, j.role, j.g, j.n, j.m, { rankId:j.rank, gio:j.h, month:month });
    }
    next();
  }
  window.addEventListener('beforeunload', function(e){ if(ckDirtyRows_()){ e.preventDefault(); e.returnValue = ''; } });

  /** Chạy fn với cấu hình của đúng tháng (mốc và rank khác nhau theo tháng). Chưa có thì tải về rồi gọi sau. */
  function ckWithCfg_(month, fn, noLoad){
    var cur = state.payCfg, c = cur && cur.month===month ? cur : (state.cfgBy||{})[month];
    if(c){ state.payCfg = c; try { return fn(); } finally { state.payCfg = cur; } }
    if(noLoad) return null;
    google.script.run.withSuccessHandler(function(res){ if(res && res.success){ (state.cfgBy = state.cfgBy||{})[month] = res; ckWithCfg_(month, fn, true); } }).withFailureHandler(function(){}).getPayrollConfig(AUTH.token, month);
    return null;
  }
  /** Danh sách kênh còn dòng thiếu cấu hình trong 1 tháng: [{chan, n}]; chan '*' = người tính gộp chưa có mốc gộp. */
  function ckMissingByChan_(){
    if(!state.payCfg) return [];
    var month = state.payCfg.month, out = ckChans_().map(function(c){ return { chan:c, n:ckRows_(c, month).filter(function(r){ return r.miss.length; }).length }; });
    if(ckOwner_()) out.push({ chan:'*', n:ckRows_('*', month).filter(function(r){ return r.miss.length && ckNvSaved_(r.name).gop; }).length });
    return out.filter(function(x){ return x.n; }).sort(function(a,b){ return b.n-a.n; });
  }
  /** Nhắc ngay trên màn Kết quả khi còn người live mà thiếu mốc/đơn giá. */
  function renderCkWarn(){
    var el = $('payCfgWarn'); if(!el) return;
    var month = $('payMonth') ? $('payMonth').value : '';
    if(!PERM.salaryEditable || state.payLocked || !month){ el.style.display = 'none'; el.innerHTML = ''; return; }
    ckWithCfg_(month, function(){
      if($('payMonth').value !== month || state.payLocked) return;
      var list = ckMissingByChan_(); el.style.display = list.length ? '' : 'none'; if(!list.length){ el.innerHTML = ''; return; }
      var total = list.reduce(function(s,x){ return s+x.n; }, 0);
      el.innerHTML = '<span><b>'+total+' dòng nhân viên đang live nhưng thiếu mốc thưởng hoặc đơn giá.</b> Lương thưởng của họ đang bị tính thiếu. '+list.map(function(x){ return (x.chan==='*'?'Gộp kênh':esc(x.chan))+' '+x.n; }).join(' · ')+'</span><button type="button" class="btn-mini" id="payCfgGo">Bổ sung</button>';
      $('payCfgGo').onclick = function(){
        if(ckDirtyRows_() && ckMonth_()!==month){ toast('Đang có thay đổi chưa lưu ở tháng '+ckMonthVN_(ckMonth_())+'. Lưu hoặc bỏ trước.', true); setPayView('config'); return; }
        CK.month = month; CK.q = ''; if(list[0].chan==='*'){ CK.pane = 'nv'; CK.nvF = 'gop'; } else { CK.pane = 'kenh'; CK.chan = list[0].chan; } setPayView('config');
      };
    });
  }

  // FIX 6 (bonus): Thêm ô "Tỷ lệ hoàn huỷ mặc định (%)" để Owner đặt fallback
  // Khi tháng nào chưa có hoàn huỷ riêng, engine sẽ dùng giá trị này.
  function renderCfgChung(){
    var el = $('cfgChung'); if(!el) return;
    if(AUTH.role !== 'owner'){ if($('cfgChungCard')) $('cfgChungCard').style.display='none'; return; }
    if($('cfgChungCard')) $('cfgChungCard').style.display='';
    var c = (state.payCfg&&state.payCfg.chung)||{};
    function f(key,label,step){ return '<div class="field"><label for="cfg_'+key+'">'+label+'</label><input type="number" id="cfg_'+key+'" value="'+(c[key]!=null?c[key]:0)+'" step="'+(step||0.01)+'"></div>'; }
    function n(key,label){ return '<input type="number" id="cfg_'+key+'" aria-label="'+label+'" value="'+(c[key]!=null?c[key]:0)+'" step="0.01">'; }
    el.innerHTML = '<h3 class="ck-h3">1. Phần trăm thưởng trên NMV</h3><div class="cfg-chung-grid">'
        + f('pct_host','Host live (%)',0.01) + f('pct_tro','Trợ live / LA (%)',0.01) + '</div>'
      + '<h3 class="ck-h3">2. Hệ số KPI</h3><div class="ck-kpi">'
        + '<div class="ck-kpi-h"><span>Tiêu chí</span><span>Đạt 100% mốc thì được</span><span>Tối đa được</span></div>'
        + '<div><span>GMV/h</span>'+n('heso_gmvh','Hệ số GMV/h')+n('tran_gmvh','Trần hệ số GMV/h')+'</div>'
        + '<div><span>NMV tháng</span>'+n('heso_nmv','Hệ số NMV')+n('tran_nmv','Trần hệ số NMV')+'</div>'
        + '<div><span>Điểm phòng live</span>'+n('heso_diem','Hệ số điểm')+n('tran_diem','Trần hệ số điểm')+'</div>'
        + '<div><span>Giờ live thực tế</span>'+n('heso_gio','Hệ số giờ live')+n('tran_gio','Trần hệ số giờ live')+'</div></div>'
      + '<p class="hint" style="margin:8px 0 0;">Giờ live thực tế so với giờ mục tiêu của rank hoặc của nhân sự. Để 0 là chưa tính vào thưởng.</p>'
      + '<h3 class="ck-h3">3. Quy đổi</h3><div class="cfg-chung-grid">'
        + f('moc_diem','Mốc điểm phòng live (điểm)',0.1) + f('vat','VAT, GMV chia cho (VD 1.08)',0.01)
        + f('hoan_huy','Tỷ lệ hoàn huỷ khi tháng chưa nhập riêng (%)',0.1) + '</div>'
      + '<button class="btn" id="cfgChungSave" style="width:auto;padding:11px 22px;">Lưu công thức chung</button>';
    if($('cfgChungSave')) $('cfgChungSave').onclick = function(){
      var keys=['pct_host','pct_tro','heso_gmvh','tran_gmvh','heso_nmv','tran_nmv','heso_diem','tran_diem','heso_gio','tran_gio','moc_diem','vat','hoan_huy'];
      var obj={}; keys.forEach(function(k){ obj[k]=Number($('cfg_'+k).value)||0; });
      confirmDialog('Lưu công thức chung?\nLương của mọi kênh, mọi nhân viên ở các tháng chưa chốt sẽ được tính lại.', function(){
      google.script.run.withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res||!res.success){ toast((res&&res.error)||'Lưu thất bại.', true); return; }
        invalidatePayCache(); toast('Đã lưu công thức chung'); state.payCfg.chung = obj;
      }).withFailureHandler(onFailure).saveThuongChung(AUTH.token, obj);
      }, { okText:'Lưu' });
    };
  }

  /* ===================== NHÂN SỰ LƯƠNG CỨNG (Owner) — tab Quản lý =====================
   * Container HTML có sẵn trong Index.html: #fixedStaffCard (trong tab-manage), gồm:
   *   fs_name, fs_role (input thêm), fs_addBtn, fs_search, fixedStaffList, fixedStaffCount
   */
  function renderFixedStaffList(){
    var card = $('fixedStaffCard'); if(!card) return;
    card.style.display = (AUTH.role === 'owner') ? '' : 'none';
    if(AUTH.role !== 'owner') return;
    google.script.run.withSuccessHandler(function(res){
      if(authGate(res)) return;
      if(!res || !res.success){ toast((res && res.error) || 'Không tải được nhân sự lương cứng.', true); return; }
      state.luongCungStaffAll = res.data || [];
      if($('fixedStaffCount')) $('fixedStaffCount').textContent = state.luongCungStaffAll.length ? state.luongCungStaffAll.length : '';
      renderFixedStaffListFiltered();
    }).withFailureHandler(onFailure).listLuongCungStaff(AUTH.token);
  }
  function renderFixedStaffListFiltered(){
    var el = $('fixedStaffList'); if(!el) return;
    var term = $('fs_search') ? $('fs_search').value.trim().toLowerCase() : '';
    var list = (state.luongCungStaffAll||[]).filter(function(s){
      if(!term) return true;
      return (s.name+' '+(s.role||'')).toLowerCase().indexOf(term) >= 0;
    });
    if(!list.length){ el.innerHTML = '<span class="staff-empty">Chưa có nhân sự lương cứng nào.</span>'; return; }
    el.innerHTML = list.map(function(s){
      return '<div class="staff-row" data-fsname="'+esc(s.name)+'">'
        + '<span class="staff-row-name">'+esc(s.name)+(s.role?(' <span class="kdim">· '+esc(s.role)+'</span>'):'')+'</span>'
        + (s.status==='active' ? '<span class="pill" style="background:#d6f4ee;color:#0c8c79">Đang nhận</span>' : '<span class="pill" style="background:var(--field);color:var(--text-faint)">Tạm dừng</span>')
        + '<button class="staff-row-merge fs-toggle" title="'+(s.status==='active'?'Tạm dừng':'Kích hoạt')+'">'+(s.status==='active'?'⏸':'▶')+'</button>'
        + '<button class="staff-row-del fs-del" title="Xoá">✕</button>'
        + '</div>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.fs-toggle'), function(b){
      b.onclick = function(){
        var row = b.closest('[data-fsname]'); var name = row.getAttribute('data-fsname');
        var s = (state.luongCungStaffAll||[]).filter(function(x){ return x.name===name; })[0];
        var newStatus = (s && s.status==='active') ? 'inactive' : 'active';
        google.script.run.withSuccessHandler(function(r){
          if(authGate(r)) return;
          if(!r||!r.success){ toast((r&&r.error)||'Cập nhật thất bại.', true); return; }
          toast('Đã cập nhật trạng thái.');
          renderFixedStaffList();
        }).withFailureHandler(onFailure).updateLuongCungStaff(AUTH.token, name, null, null, newStatus);
      };
    });
    Array.prototype.forEach.call(el.querySelectorAll('.fs-del'), function(b){
      b.onclick = function(){
        var row = b.closest('[data-fsname]'); var name = row.getAttribute('data-fsname');
        confirmDialog('Xoá nhân sự lương cứng "'+name+'"?\n(Toàn bộ lương cứng theo tháng của người này sẽ bị xoá.)', function(){
          overlay(true);
          google.script.run.withSuccessHandler(function(r){
            overlay(false);
            if(authGate(r)) return;
            if(!r||!r.success){ toast((r&&r.error)||'Xoá thất bại.', true); return; }
            toast('Đã xoá.');
            renderFixedStaffList();
          }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).deleteLuongCungStaff(AUTH.token, name);
        }, {danger:true, okText:'Xoá'});
      };
    });
  }
  function addFixedStaffUI(){
    var name = $('fs_name').value.trim();
    var role = $('fs_role').value.trim();
    if(!name){ toast('Nhập tên nhân sự.', true); return; }
    overlay(true);
    google.script.run.withSuccessHandler(function(res){
      overlay(false);
      if(authGate(res)) return;
      if(!res||!res.success){ toast((res&&res.error)||'Thêm thất bại.', true); return; }
      toast('Đã thêm "'+name+'".');
      $('fs_name').value=''; $('fs_role').value='';
      renderFixedStaffList();
    }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).addLuongCungStaff(AUTH.token, name, role, '');
  }

  /* ===================== LƯƠNG CỨNG THEO THÁNG (Owner) — subtab "Lương cứng" =====================
   * Bảng nhập liệu trong #fixedView: mỗi nhân sự 1 dòng, làm nhiều kênh thì mỗi kênh 1 dòng.
   * Bấm Lưu là thay toàn bộ lương cứng của tháng, nên mọi dòng đã lưu đều phải hiện trong bảng.
   */
  /** Trả về tháng liền trước dạng "yyyy-MM". */
  function prevMonthStr(m){
    var p = String(m||'').split('-');
    var y = Number(p[0]), mo = Number(p[1]);
    if(!y || !mo) return '';
    mo -= 1;
    if(mo < 1){ mo = 12; y -= 1; }
    return y + '-' + ('0'+mo).slice(-2);
  }

  /* FX: dữ liệu đang sửa. people = [{ name, role, off, items:[{ channel, amount, note }] }], mỗi item là 1 dòng.
   * copied = tháng chưa lưu, đang lấy sẵn số tháng trước; locked = tháng đã chốt, chỉ xem. */
  function newFX_(){ return { month:'', people:[], copied:'', locked:false, dirty:false, view:'', bad:null, req:0 }; }
  var FX = newFX_();
  function fxHas_(it){ return !!(it.amount || it.note); }
  function fxSum_(p){ return p.items.reduce(function(s, it){ return s + (Number(it.amount)||0); }, 0); }
  function fxLabel_(m){ return m.slice(5)+'/'+m.slice(0,4); }

  /** Mở tab: đang sửa dở tháng này thì giữ nguyên, không tải đè lên. */
  function renderFixedSalaryMonth(force){
    if(AUTH.role !== 'owner' || !$('fixedMonth')) return;
    if(!$('fixedMonth').value) $('fixedMonth').value = curMonthStr();
    var month = $('fixedMonth').value;
    if(force !== true && FX.dirty && FX.month === month){ fxRender_(); return; }
    var req = FX.req + 1, got = {}, tk = AUTH.token; FX.req = req;
    if(FX.month !== month) $('fixedSalaryList').innerHTML = '<div class="empty">Đang tải lương cứng tháng '+fxLabel_(month)+'…</div>';
    var fail = function(msg){ if(FX.req !== req) return; $('fixedSalaryList').innerHTML = '<div class="empty">Không tải được lương cứng. <button type="button" class="btn-ghost" data-fxreload="1">Tải lại</button></div>'; toast(msg || 'Không tải được lương cứng.', true); FX.month = ''; };
    var show = function(rows, copied){
      var by = {}, people = [];
      rows.forEach(function(r){ var k = normName(r.name); (by[k] = by[k] || []).push({ channel:r.channel, amount:Number(r.amount)||0, note:r.note||'' }); });
      got.staff.forEach(function(x){
        var k = normName(x.name), its = by[k], off = x.status !== 'active'; delete by[k];
        if(!its && got.lock) return; // tháng đã chốt: chỉ hiện người có lương
        if(off && (!its || copied)) return; // đã nghỉ: chỉ hiện ở tháng có lương đã lưu, để bấm Lưu không làm mất
        people.push({ name:x.name, role:x.role||'', off:off, items:its||[] });
      });
      if(!copied) Object.keys(by).forEach(function(k){ var r = rows.filter(function(x){ return normName(x.name) === k; })[0]; people.push({ name:r.name, role:'', off:true, items:by[k] }); });
      people.forEach(function(p){ p.first = p.items.length ? 0 : 1; }); people.sort(function(m, n){ return m.first - n.first || m.name.localeCompare(n.name, 'vi'); });
      FX = { month:month, people:people, copied:copied, locked:!!got.lock, dirty:false, view:FX.view, bad:null, req:req };
      fxRender_();
    };
    var step = function(k, pick){ return function(res){
      if(FX.req !== req || tk !== AUTH.token) return; if(authGate(res)) return;
      if(!res || !res.success){ fail(res && res.error); return; }
      got[k] = pick(res); if(!('staff' in got) || !('rows' in got) || !('lock' in got)) return;
      var prev = prevMonthStr(month);
      if(got.rows.length || got.lock || !prev){ show(got.rows, ''); return; }
      google.script.run.withSuccessHandler(function(r){ if(FX.req !== req || tk !== AUTH.token) return; if(authGate(r)) return; var L = r && r.success ? r.data||[] : []; show(L, L.length ? prev : ''); })
        .withFailureHandler(function(){ if(FX.req === req) show([], ''); }).getLuongCungByMonth(tk, prev);
    }; };
    var err = function(){ fail(); };
    google.script.run.withSuccessHandler(step('staff', function(r){ return r.data||[]; })).withFailureHandler(err).listLuongCungStaff(tk);
    google.script.run.withSuccessHandler(step('rows', function(r){ return r.data||[]; })).withFailureHandler(err).getLuongCungByMonth(tk, month);
    google.script.run.withSuccessHandler(step('lock', function(r){ return r.lock; })).withFailureHandler(err).getMonthLockStatus(tk, month);
  }
  function fxVisible_(){
    var q = normName($('fixedSalarySearch') ? $('fixedSalarySearch').value : '');
    return FX.people.filter(function(p){
      var has = p.items.some(fxHas_);
      if(FX.view === 'co' && !has) return false; if(FX.view === 'chua' && has) return false;
      return !q || normName(p.name+' '+p.role).indexOf(q) >= 0;
    });
  }
  function fxRowHTML_(p, pi, it, i, n){
    var ro = FX.locked, dis = ro ? ' disabled' : '', used = {}, bad = FX.bad && FX.bad.p === pi && FX.bad.i === i;
    p.items.forEach(function(x, j){ if(j !== i && x.channel) used[x.channel] = 1; });
    var ch = (state.channels||[]).filter(function(c){ return !used[c]; }); if(it.channel && ch.indexOf(it.channel) < 0) ch.unshift(it.channel);
    var who = p.name+(n > 1 ? ', dòng '+(i+1) : '');
    return '<tr class="'+(i === 0 ? 'fx-first' : '')+(p.off ? ' fx-off' : '')+'" data-p="'+pi+'" data-i="'+i+'">'
      + (i === 0 ? '<td class="fx-who" rowspan="'+n+'"><b>'+esc(p.name)+'</b>'+(p.off ? ' <span class="fx-tag">Đã nghỉ</span>' : '')+(p.role ? '<div class="fx-role">'+esc(p.role)+'</div>' : '')+(n > 1 ? '<div class="fx-sum">Tổng <span data-fxsum="'+pi+'">'+fmtVND(fxSum_(p))+'</span>đ</div>' : '')+'</td>' : '')
      + '<td class="fx-ch"><select data-fx="channel" aria-label="Kênh của '+esc(who)+'"'+(bad ? ' class="bad"' : '')+dis+'><option value="">Chọn kênh…</option>'+ch.map(function(c){ return '<option value="'+esc(c)+'"'+(c === it.channel ? ' selected' : '')+'>'+esc(c)+'</option>'; }).join('')+'</select></td>'
      + '<td class="fx-amt"><div class="fx-money"><input type="text" inputmode="numeric" class="numfmt" data-fx="amount" value="'+(it.amount ? fmtThousand(it.amount) : '')+'" placeholder="0" aria-label="Lương cứng của '+esc(who)+'"'+dis+'><span>đ</span></div></td>'
      + '<td class="fx-note"><input type="text" data-fx="note" value="'+esc(it.note)+'" placeholder="Ghi chú" aria-label="Ghi chú của '+esc(who)+'"'+dis+'></td>'
      + '<td class="fx-act">'+(ro ? '' : (i === n-1 ? '<button type="button" class="fx-add" data-fxadd="1" title="Thêm một kênh cho '+esc(p.name)+'">+ Kênh</button>' : '')
        + (n > 1 || it.channel || fxHas_(it) ? '<button type="button" class="fx-del" data-fxdel="1" title="Xoá dòng này" aria-label="Xoá dòng '+esc(it.channel||'này')+' của '+esc(p.name)+'">✕</button>' : ''))+'</td></tr>';
  }
  function fxRender_(){
    var el = $('fixedSalaryList'); if(!el || !FX.month) return;
    FX.people.forEach(function(p){ if(!p.items.length) p.items.push({ channel:'', amount:0, note:'' }); });
    var L = fxVisible_(), old = el.querySelector('.fx-scroll'), top = old ? old.scrollTop : 0;
    if(!FX.people.length) el.innerHTML = '<div class="empty"><div class="big">💼</div>Chưa có nhân sự lương cứng đang hoạt động. Thêm ở tab <b>Quản lý</b>.</div>';
    else if(!L.length) el.innerHTML = '<div class="empty">Không có nhân sự nào khớp bộ lọc.</div>';
    else {
      el.innerHTML = '<div class="fx-scroll"><table class="fx-table"><thead><tr><th class="fx-who">Nhân sự</th><th class="fx-ch">Kênh</th><th class="fx-amt">Lương cứng</th><th class="fx-note">Ghi chú</th><th class="fx-act"></th></tr></thead><tbody>'
        + L.map(function(p){ var pi = FX.people.indexOf(p); return p.items.map(function(it, i){ return fxRowHTML_(p, pi, it, i, p.items.length); }).join(''); }).join('')+'</tbody></table></div>';
      el.querySelector('.fx-scroll').scrollTop = top;
    }
    fxHead_();
  }
  /** Thanh trên cùng: tổng tiền, số người theo bộ lọc, trạng thái đã lưu hay chưa. */
  function fxHead_(){
    var has = FX.people.filter(function(p){ return p.items.some(fxHas_); }).length, all = FX.people.length, tot = FX.people.reduce(function(s, p){ return s + fxSum_(p); }, 0);
    $('fixedTotal').innerHTML = '<b>'+fmtVND(tot)+'đ</b><span>'+has+' người có lương cứng</span>';
    var N = { '':all, co:has, chua:all-has }, T = { '':'Tất cả', co:'Có lương', chua:'Chưa nhập' };
    Array.prototype.forEach.call(document.querySelectorAll('#fixedView [data-fxview]'), function(b){ var v = b.getAttribute('data-fxview'); b.textContent = T[v]+' ('+N[v]+')'; b.setAttribute('aria-pressed', v === FX.view); });
    var st = $('fixedState'), m = fxLabel_(FX.month), txt = '', cls = '';
    if(FX.locked){ txt = '🔒 Tháng '+m+' đã chốt lương nên chỉ xem được. Muốn sửa thì mở chốt ở mục <b>Kết quả</b>.'; cls = 'lock'; }
    else if(FX.copied) { txt = '<b>Tháng '+m+' chưa lưu lương cứng</b> nên bảng lương tháng này chưa tính khoản này. Bên dưới là số tháng '+fxLabel_(FX.copied)+' lấy sẵn'+(FX.dirty ? ', kèm phần bạn vừa sửa' : '')+'. Kiểm tra rồi bấm Lưu.'; cls = 'warn'; }
    else if(FX.dirty){ txt = 'Có thay đổi chưa lưu.'; cls = 'warn'; }
    st.innerHTML = txt; st.className = 'fx-state '+cls; st.style.display = txt ? '' : 'none';
    $('fixedSaveBtn').style.display = FX.locked ? 'none' : ''; $('fixedSaveBtn').disabled = !(FX.dirty || FX.copied);
    $('fixedSaveBtn').textContent = 'Lưu lương cứng tháng '+Number(FX.month.slice(5));
  }
  function fxAt_(e){ var tr = e.target.closest('tr[data-p]'); if(!tr) return null; var p = +tr.getAttribute('data-p'), i = +tr.getAttribute('data-i'); return { tr:tr, p:p, i:i, person:FX.people[p], it:FX.people[p] && FX.people[p].items[i] }; }
  function fxFocus_(p, i, f){ var t = document.querySelector('#fixedSalaryList tr[data-p="'+p+'"][data-i="'+i+'"] [data-fx="'+f+'"]'); if(t){ t.focus({ preventScroll:true }); t.scrollIntoView({ block:'nearest' }); } }
  function fxEdit_(e){
    var f = e.target.getAttribute && e.target.getAttribute('data-fx'), x = f && fxAt_(e); if(!x || !x.it || FX.locked) return;
    x.it[f] = f === 'amount' ? unfmtNum(e.target.value) : e.target.value; FX.dirty = true;
    if(FX.bad && FX.bad.p === x.p && FX.bad.i === x.i && x.it.channel) FX.bad = null;
    if(f === 'channel'){ fxRender_(); fxFocus_(x.p, x.i, 'channel'); return; }
    var s = document.querySelector('#fixedSalaryList [data-fxsum="'+x.p+'"]'); if(s) s.textContent = fmtVND(fxSum_(x.person));
    fxHead_();
  }
  function bindFixed_(){
    if(!$('fixedView')) return;
    var box = $('fixedSalaryList');
    box.addEventListener('input', function(e){ if(e.target.tagName !== 'SELECT') fxEdit_(e); });
    box.addEventListener('change', function(e){ if(e.target.tagName === 'SELECT') fxEdit_(e); });
    box.addEventListener('focusin', function(e){ if(e.target.getAttribute('data-fx') === 'amount') e.target.select(); });
    // Enter ở ô tiền: xuống ô tiền kế tiếp, nhập liên tục như Excel
    box.addEventListener('keydown', function(e){
      if(e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !e.target.getAttribute('data-fx') || e.target.tagName === 'SELECT') return;
      e.preventDefault(); var L = Array.prototype.slice.call(box.querySelectorAll('[data-fx="'+e.target.getAttribute('data-fx')+'"]')), n = L[L.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; if(n) n.focus();
    });
    box.addEventListener('click', function(e){
      if(e.target.closest('[data-fxreload]')){ renderFixedSalaryMonth(true); return; }
      var b = e.target.closest('[data-fxadd],[data-fxdel]'), x = b && fxAt_(e); if(!x || !x.person || FX.locked) return;
      if(b.hasAttribute('data-fxadd')){ x.person.items.push({ channel:'', amount:0, note:'' }); fxRender_(); fxFocus_(x.p, x.person.items.length-1, 'channel'); return; }
      if(x.it.channel || fxHas_(x.it)) FX.dirty = true;
      x.person.items.splice(x.i, 1); FX.bad = null; fxRender_();
    });
    $('fixedView').addEventListener('click', function(e){ var b = e.target.closest('[data-fxview]'); if(b){ FX.view = b.getAttribute('data-fxview'); fxRender_(); } });
    $('fixedSalarySearch').addEventListener('input', fxRender_);
    $('fixedMonth').addEventListener('change', function(){
      var m = this.value, inp = this; if(!m){ this.value = FX.month || curMonthStr(); return; }
      if(!FX.dirty || m === FX.month){ renderFixedSalaryMonth(); return; }
      inp.value = FX.month;
      confirmDialog('Lương cứng tháng '+fxLabel_(FX.month)+' có thay đổi chưa lưu. Chuyển sang tháng '+fxLabel_(m)+' sẽ mất phần vừa sửa.', function(){ inp.value = m; renderFixedSalaryMonth(true); }, { okText:'Bỏ thay đổi, chuyển tháng', danger:true });
    });
    $('fixedSaveBtn').addEventListener('click', saveFixedSalaryMonthUI);
    window.addEventListener('beforeunload', function(e){ if(FX.dirty && AUTH.token){ e.preventDefault(); e.returnValue = ''; } });
  }
  function saveFixedSalaryMonthUI(){
    if(!FX.month || FX.locked) return;
    var items = [], bad = null;
    FX.people.forEach(function(p, pi){ p.items.forEach(function(it, i){
      var note = String(it.note||'').trim();
      if(!it.channel){ if((it.amount || note) && !bad) bad = { p:pi, i:i, name:p.name }; return; }
      if(it.amount || note) items.push({ name:p.name, channel:it.channel, amount:it.amount, note:note });
    }); });
    if(bad){ FX.bad = bad; FX.view = ''; $('fixedSalarySearch').value = ''; fxRender_(); fxFocus_(bad.p, bad.i, 'channel'); toast('Chọn kênh cho '+bad.name+' rồi lưu lại.', true); return; }
    var month = FX.month;
    var send = function(){
      overlay(true);
      google.script.run.withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Lưu thất bại.', true); return; }
        invalidatePayCache(); FX.dirty = false;
        toast('Đã lưu lương cứng tháng '+fxLabel_(month)+': '+fmtVND(items.reduce(function(s, x){ return s + x.amount; }, 0))+'đ.');
        renderFixedSalaryMonth(true);
        if($('tab-payroll') && $('tab-payroll').style.display !== 'none') calcPayroll();
      }).withFailureHandler(function(e){ overlay(false); onFailure(e); }).saveLuongCungBatch(AUTH.token, month, items);
    };
    if(items.length) send(); else confirmDialog('Không có ai có lương cứng trong tháng '+fxLabel_(month)+'. Lưu sẽ xoá hết lương cứng đã nhập của tháng này.', send, { okText:'Vẫn lưu', danger:true });
  }


  /* ===================== XUẤT EXCEL (.xlsx) =====================
   * Xuất dữ liệu ĐANG LỌC ra file Excel 4 sheet để dễ kiểm tra:
   *   - Chi tiết:     mọi ca (15 cột)
   *   - Theo ngày:    tổng hợp theo ngày (chỉ tính Host cho doanh số)
   *   - Theo nhân sự: tổng hợp theo nhân sự, xếp GMV giảm dần
   *   - Theo kênh:    tổng hợp theo kênh, xếp doanh số giảm dần
   * Yêu cầu: thư viện SheetJS đã được nạp ở Index.html (biến XLSX toàn cục).
   */
  function exportXLSX(){
    var rows = getFiltered();
    if(!rows.length){ toast('Không có dữ liệu để xuất.', true); return; }
    if(typeof XLSX === 'undefined'){
      toast('Thư viện Excel chưa tải xong. Hãy tải lại trang (⌘+Shift+R) rồi thử lại.', true);
      return;
    }
    var dayName = ['CN','T2','T3','T4','T5','T6','T7'];
    var wb = XLSX.utils.book_new();

    // ── SHEET 1: Chi tiết ca live ─────────────────────────────
    var detHead = ['Ngày','Thứ','Loại ngày','Tên nhân sự','Vị trí','Kênh',
                   'Bắt đầu','Kết thúc','Giờ live','GMV đầu ca','GMV cuối ca','GMV ghi nhận','Ghi chú','Trạng thái','Mã ca'];
    var detData = [detHead];
    rows.forEach(function(r){
      var d = new Date(r.date + 'T00:00:00');
      var wd = isNaN(d.getTime()) ? '' : dayName[d.getDay()];
      var dt = dayType(r.date);
      detData.push([
        r.date, wd, dt ? dt.label : '',
        r.name, r.position, r.channel,
        r.start, r.end || '',
        Number(r.hours) || 0,
        Number(r.gmvStart) || 0,
        Number(r.gmvEnd) || 0,
        Number(r.gmv) || 0,
        r.note || '',
        r.open ? 'Đang live' : 'Đã xong',
        shiftCode(r.id)
      ]);
    });
    var ws1 = XLSX.utils.aoa_to_sheet(detData);
    ws1['!cols'] = [
      {wch:12},{wch:5},{wch:12},{wch:22},{wch:14},{wch:18},
      {wch:8},{wch:8},{wch:9},{wch:14},{wch:14},{wch:14},{wch:26},{wch:11},{wch:11}
    ];
    ws1['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:0,c:0}, e:{r:detData.length-1, c:detHead.length-1} }) };
    applyNumFmt_(ws1, ['I'], '#,##0.00');
    applyNumFmt_(ws1, ['J','K','L'], '#,##0');
    XLSX.utils.book_append_sheet(wb, ws1, 'Chi tiết');

    // ── SHEET 2: Tổng theo ngày ──────────────────────────────
    // Doanh số & giờ Host = chỉ tính vị trí Host Live (giống UI Tổng quan)
    var byDay = {};
    rows.forEach(function(r){
      if(r.open) return; // bỏ qua ca đang mở (chưa kết thúc)
      var d = byDay[r.date] = byDay[r.date] || {shifts:0, hostHours:0, hostGmv:0, chans:{}, totalGmv:0};
      d.shifts++;
      d.totalGmv += Number(r.gmv) || 0;
      if(String(r.position).toLowerCase().indexOf('host') >= 0){
        d.hostHours += Number(r.hours) || 0;
        d.hostGmv += Number(r.gmv) || 0;
      }
      d.chans[r.channel] = true;
    });
    var dayHead = ['Ngày','Thứ','Loại ngày','Số ca','Giờ live chính (Host)','Doanh số (Host)','GMV/giờ','Số kênh live'];
    var dayData = [dayHead];
    Object.keys(byDay).sort().forEach(function(date){
      var d = byDay[date];
      var dObj = new Date(date + 'T00:00:00');
      var wd = isNaN(dObj.getTime()) ? '' : dayName[dObj.getDay()];
      var dt = dayType(date);
      dayData.push([
        date, wd, dt ? dt.label : '',
        d.shifts,
        Math.round(d.hostHours * 100) / 100,
        d.hostGmv,
        d.hostHours ? Math.round(d.hostGmv/d.hostHours) : 0,
        Object.keys(d.chans).length
      ]);
    });
    var ws2 = XLSX.utils.aoa_to_sheet(dayData);
    ws2['!cols'] = [{wch:12},{wch:5},{wch:12},{wch:8},{wch:20},{wch:16},{wch:14},{wch:11}];
    ws2['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:0,c:0}, e:{r:dayData.length-1, c:dayHead.length-1} }) };
    applyNumFmt_(ws2, ['E'], '#,##0.00');
    applyNumFmt_(ws2, ['F','G'], '#,##0');
    XLSX.utils.book_append_sheet(wb, ws2, 'Theo ngày');

    // ── SHEET 3: Tổng theo nhân sự ────────────────────────────
    var byStaff = {};
    rows.forEach(function(r){
      if(r.open) return;
      var s = byStaff[r.name] = byStaff[r.name] || {shifts:0, hours:0, gmv:0, chans:{}};
      s.shifts++;
      s.hours += Number(r.hours) || 0;
      s.gmv += Number(r.gmv) || 0;
      s.chans[r.channel] = true;
    });
    var staffHead = ['Tên nhân sự','Số ca','Tổng giờ','Tổng GMV','GMV/giờ (TB)','Số kênh làm'];
    var staffData = [staffHead];
    Object.keys(byStaff).sort(function(a,b){ return byStaff[b].gmv - byStaff[a].gmv; }).forEach(function(name){
      var s = byStaff[name];
      staffData.push([
        name, s.shifts,
        Math.round(s.hours * 100) / 100,
        s.gmv,
        s.hours ? Math.round(s.gmv/s.hours) : 0,
        Object.keys(s.chans).length
      ]);
    });
    var ws3 = XLSX.utils.aoa_to_sheet(staffData);
    ws3['!cols'] = [{wch:24},{wch:8},{wch:11},{wch:15},{wch:14},{wch:11}];
    ws3['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:0,c:0}, e:{r:staffData.length-1, c:staffHead.length-1} }) };
    applyNumFmt_(ws3, ['C'], '#,##0.00');
    applyNumFmt_(ws3, ['D','E'], '#,##0');
    XLSX.utils.book_append_sheet(wb, ws3, 'Theo nhân sự');

    // ── SHEET 4: Tổng theo kênh ───────────────────────────────
    var byChan = {};
    rows.forEach(function(r){
      if(r.open) return;
      var c = byChan[r.channel] = byChan[r.channel] || {shifts:0, hostHours:0, hostGmv:0, staffs:{}};
      c.shifts++;
      if(String(r.position).toLowerCase().indexOf('host') >= 0){
        c.hostHours += Number(r.hours) || 0;
        c.hostGmv += Number(r.gmv) || 0;
      }
      c.staffs[r.name] = true;
    });
    var chanHead = ['Kênh','Số ca','Giờ Host','Doanh số (Host)','GMV/giờ','Số nhân sự'];
    var chanData = [chanHead];
    Object.keys(byChan).sort(function(a,b){ return byChan[b].hostGmv - byChan[a].hostGmv; }).forEach(function(ch){
      var c = byChan[ch];
      chanData.push([
        ch, c.shifts,
        Math.round(c.hostHours * 100) / 100,
        c.hostGmv,
        c.hostHours ? Math.round(c.hostGmv/c.hostHours) : 0,
        Object.keys(c.staffs).length
      ]);
    });
    var ws4 = XLSX.utils.aoa_to_sheet(chanData);
    ws4['!cols'] = [{wch:20},{wch:8},{wch:11},{wch:16},{wch:14},{wch:11}];
    ws4['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:0,c:0}, e:{r:chanData.length-1, c:chanHead.length-1} }) };
    applyNumFmt_(ws4, ['C'], '#,##0.00');
    applyNumFmt_(ws4, ['D','E'], '#,##0');
    XLSX.utils.book_append_sheet(wb, ws4, 'Theo kênh');

    // ── Tên file: gắn theo kỳ + kênh + tên đang lọc ──────────
    var period = $('filterPeriod').value;
    var chFil = $('filterChannel').value;
    var nmFil = $('filterName').value.trim();
    var parts = ['ca-live'];
    if(period === 'today') parts.push('hom-nay');
    else if(period === 'week') parts.push('tuan-nay');
    else if(period === 'month') parts.push('thang-nay');
    else if(period === 'custom'){
      var f = $('filterFrom').value, t = $('filterTo').value;
      if(f || t) parts.push((f || '').replace(/-/g,'') + '-' + (t || '').replace(/-/g,''));
    } else parts.push('tat-ca');
    if(chFil) parts.push(chFil.replace(/\s+/g,'-'));
    if(nmFil) parts.push(nmFil.replace(/\s+/g,'-'));
    var fname = parts.join('_') + '_xuat-' + new Date().toISOString().slice(0,10).replace(/-/g,'') + '.xlsx';
    // Loại bỏ ký tự không hợp lệ trên tên file
    fname = fname.replace(/[\/\\:*?"<>|]/g, '');

    XLSX.writeFile(wb, fname);
    toast('✓ Đã xuất ' + rows.length + ' ca ra file "' + fname + '"');
  }

  // Đặt định dạng số cho 1 dải cột (áp từ dòng 2 trở đi để chừa header).
  function applyNumFmt_(ws, cols, fmt){
    if(!ws['!ref']) return;
    var range = XLSX.utils.decode_range(ws['!ref']);
    for(var R = 1; R <= range.e.r; R++){
      for(var i = 0; i < cols.length; i++){
        var addr = cols[i] + (R + 1);
        var cell = ws[addr];
        if(cell && cell.t === 'n') cell.z = fmt;
      }
    }
  }

  /* ===================== TÀI KHOẢN (Owner) ===================== */
  function loadUsers(){
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Không tải được tài khoản.', true); return; }
        usersCache = res.data || [];
        if($('tab-users').style.display !== 'none') renderUsers();
      })
      .withFailureHandler(onFailure)
      .listUsers(AUTH.token);
  }

  function refreshUserFormOptions(){
    if(!$('nu_channel')) return;
    $('nu_channel').innerHTML = state.channels.map(function(n){
      return '<label class="chk"><input type="checkbox" value="'+esc(n)+'"> '+esc(n)+'</label>';
    }).join('') || '<span style="color:var(--text-faint);font-size:13px">Chưa có kênh nào.</span>';
    $('nu_staff').innerHTML = '<option value="">— Chọn nhân sự —</option>' +
      state.staff.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join('');
    if($('nu_managed')){
      $('nu_managed').innerHTML = state.channels.map(function(n){
        return '<label class="chk"><input type="checkbox" value="'+esc(n)+'"> '+esc(n)+'</label>';
      }).join('') || '<span style="color:var(--text-faint);font-size:13px">Chưa có kênh nào.</span>';
    }
  }
  function selectedNuManaged(){
    if(!$('nu_managed')) return [];
    return Array.prototype.slice.call($('nu_managed').querySelectorAll('input:checked')).map(function(c){ return c.value; });
  }

  function selectedNuChannels(){
    return Array.prototype.slice.call($('nu_channel').querySelectorAll('input:checked')).map(function(c){ return c.value; });
  }

  function onRoleChange(){
    var r = $('nu_role').value;
    $('nu_channelWrap').style.display = (r==='lead' || r==='staff') ? '' : 'none';
    if($('nu_channelLabel')){
      $('nu_channelLabel').textContent = r==='lead' ? 'Kênh phụ trách (chọn nhiều)' : 'Kênh được làm (chọn nhiều)';
    }
    $('nu_staffWrap').style.display = (r==='staff' || r==='lead') ? '' : 'none';
    $('nu_staffLbl').textContent = r==='lead' ? 'Gắn với nhân sự (tuỳ chọn, để Lead tự check-in khi đi live)' : 'Gắn với nhân sự';
    // Quyền Lead Live (kênh quản lý) chỉ áp cho Nhân viên; Lead không gán được
    if($('nu_managedWrap')) $('nu_managedWrap').style.display = (r==='staff' && !PERM.usersLimited) ? '' : 'none';
  }

  function renderUsers(){
    if(!PERM.manageUsers) return;
    refreshUserFormOptions();
    // Lead: khoá vai trò = Nhân viên, ẩn lựa chọn vai trò & kênh
    if(PERM.usersLimited){
      $('nu_role').value = 'staff';
      $('nu_roleWrap').style.display = 'none';
      if($('nu_hint')) $('nu_hint').textContent = 'Tạo tài khoản đăng nhập cho nhân sự thuộc kênh bạn quản lý. Mật khẩu được mã hoá khi lưu.';
      if($('toggleCreateUser')) $('toggleCreateUser').style.display = '';
    } else {
      $('nu_roleWrap').style.display = '';
      if($('toggleCreateUser')) $('toggleCreateUser').style.display = '';
    }
    onRoleChange();
    var term = $('userSearch') ? $('userSearch').value.trim().toLowerCase() : '';
    var list = usersCache.filter(function(u){
      if(!term) return true;
      var hay = [u.username, roleLabel(u.role), u.staff, String(u.channel).split('|').join(' ')].join(' ').toLowerCase();
      return hay.indexOf(term) >= 0;
    });
    var rows = list.map(function(u){
      var chan = u.channel ? esc(String(u.channel).split('|').join(', ')) : '<span style="color:var(--text-faint)">—</span>';
      var staff = u.staff ? esc(u.staff) : '<span style="color:var(--text-faint)">—</span>';
      var isMe = u.username.toLowerCase() === String(AUTH.username).toLowerCase();
      var mng = String(u.managed||'').split('|').filter(function(c){ return c.trim(); });
      var leadBadge = (u.role==='staff' && mng.length)
        ? ' <span class="pill" style="background:#fff3d6;color:#9a6a00" title="Nhân viên này đang là Lead Live, quản lý: '+esc(mng.join(', '))+'">👑 Lead Live: '+esc(mng.join(', '))+'</span>'
        : '';
      var acts = '<button class="act" data-edu="'+esc(u.username)+'" title="'+(PERM.usersLimited?'Sửa kênh':'Sửa vai trò / phạm vi')+'">✎</button>'
        + ((isMe || PERM.usersLimited) ? '' :
            '<button class="act" data-rst="'+esc(u.username)+'" title="Đặt lại mật khẩu">🔑</button>'
          + '<button class="act del" data-delu="'+esc(u.username)+'" title="Xoá tài khoản">✕</button>');
      return '<tr><td><b>'+esc(u.username)+'</b>'+(isMe?' <span class="pill la" style="font-size:10px">bạn</span>':'')+'</td>'
        + '<td><span class="pill '+roleCls(u.role)+'">'+roleLabel(u.role)+'</span>'+leadBadge+'</td>'
        + '<td>'+staff+'</td>'
        + '<td>'+chan+'</td>'
        + '<td style="text-align:right;white-space:nowrap">'+acts+'</td></tr>';
    }).join('');
    $('usersBody').innerHTML = rows || '<tr><td colspan="5" style="color:var(--text-faint)">'+(term?'Không tìm thấy tài khoản phù hợp.':'Chưa có tài khoản.')+'</td></tr>';
    Array.prototype.forEach.call($('usersBody').querySelectorAll('[data-edu]'), function(b){ b.onclick = function(){ startEditUser(b.getAttribute('data-edu')); }; });
    Array.prototype.forEach.call($('usersBody').querySelectorAll('[data-rst]'), function(b){ b.onclick = function(){ resetPwUI(b.getAttribute('data-rst')); }; });
    Array.prototype.forEach.call($('usersBody').querySelectorAll('[data-delu]'), function(b){ b.onclick = function(){ deleteUserUI(b.getAttribute('data-delu')); }; });
  }

  function startEditUser(username){
    var u = usersCache.filter(function(x){ return x.username === username; })[0];
    if(!u) return;
    editingUser = username;
    $('userFormTitle').textContent = 'Sửa tài khoản: ' + username;
    $('nu_userWrap').style.display = 'none';     // không đổi tên đăng nhập
    $('nu_passWrap').style.display = 'none';     // mật khẩu đổi qua nút 🔑
    // Lead chỉ được sửa KÊNH -> khoá vai trò & nhân sự
    $('nu_roleWrap').style.display = PERM.usersLimited ? 'none' : '';
    $('nu_role').value = u.role;
    $('nu_createBtn').textContent = 'Lưu thay đổi';
    $('nu_cancelBtn').style.display = '';
    refreshUserFormOptions();
    if(u.role === 'lead' || u.role === 'staff'){
      var mine = {}; String(u.channel).split('|').forEach(function(c){ mine[c.trim().toLowerCase()] = true; });
      Array.prototype.forEach.call($('nu_channel').querySelectorAll('input'), function(c){ c.checked = !!mine[c.value.toLowerCase()]; });
    }
    if(u.role === 'staff' || u.role === 'lead'){ $('nu_staff').value = u.staff || ''; }
    if($('nu_newStaff')) $('nu_newStaff').value = '';
    if($('nu_managed')){
      var mng = {}; String(u.managed||'').split('|').forEach(function(c){ mng[c.trim().toLowerCase()] = true; });
      Array.prototype.forEach.call($('nu_managed').querySelectorAll('input'), function(c){ c.checked = !!mng[c.value.toLowerCase()]; });
    }
    onRoleChange();
    if(PERM.usersLimited){ $('nu_channelWrap').style.display = ''; $('nu_staffWrap').style.display = 'none'; } // Lead: chỉ kênh
    if($('userFormCard')) $('userFormCard').style.display = '';
    $('userFormCard').scrollIntoView({behavior:'smooth', block:'start'});
  }

  function cancelEditUser(){
    editingUser = null;
    $('userFormTitle').textContent = 'Tạo tài khoản';
    $('nu_userWrap').style.display = '';
    $('nu_passWrap').style.display = '';
    $('nu_user').value = ''; $('nu_pass').value = '';
    if($('nu_newStaff')) $('nu_newStaff').value = '';
    if($('nu_staff')) $('nu_staff').selectedIndex = 0;
    // Bỏ chọn toàn bộ kênh làm việc + kênh quản lý (tránh "lẫn" sang tài khoản mới)
    if($('nu_channel')) Array.prototype.forEach.call($('nu_channel').querySelectorAll('input'), function(c){ c.checked = false; });
    if($('nu_managed')) Array.prototype.forEach.call($('nu_managed').querySelectorAll('input'), function(c){ c.checked = false; });
    $('nu_createBtn').textContent = 'Tạo tài khoản';
    if($('userFormCard')) $('userFormCard').style.display = 'none';
    onRoleChange();
  }

  function openCreateUserForm(){
    cancelEditUser();              // reset về chế độ tạo mới
    $('userFormCard').style.display = '';
    refreshUserFormOptions();
    onRoleChange();
    $('userFormCard').scrollIntoView({behavior:'smooth', block:'start'});
  }

  function submitUserForm(){
    var role = PERM.usersLimited ? 'staff' : $('nu_role').value;
    var channels = (role==='lead' || role==='staff') ? selectedNuChannels().join('|') : '';
    var managed = (role==='staff' && !PERM.usersLimited) ? selectedNuManaged().join('|') : '';
    var newStaff = $('nu_newStaff') ? $('nu_newStaff').value.trim() : '';
    var staff = newStaff || $('nu_staff').value;
    if(role==='lead' && !channels){ toast('Chọn ít nhất 1 kênh cho Lead.', true); return; }
    if(role==='staff' && !staff){ toast('Chọn nhân sự cho tài khoản nhân viên.', true); return; }

    if(editingUser){
      overlay(true);
      google.script.run
        .withSuccessHandler(function(res){
          overlay(false);
          if(authGate(res)) return;
          if(!res || !res.success){ toast((res && res.error) || 'Cập nhật thất bại.', true); return; }
          toast('Đã cập nhật tài khoản "'+editingUser+'".');
          cancelEditUser();
          loadUsers();
        })
        .withFailureHandler(onFailure)
        .updateUser(AUTH.token, editingUser, role, channels, staff, managed);
      return;
    }

    var u = $('nu_user').value.trim();
    var p = $('nu_pass').value;
    if(!u || !p){ toast('Nhập tên đăng nhập và mật khẩu.', true); return; }
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Tạo tài khoản thất bại.', true); return; }
        toast('Đã tạo tài khoản "'+u+'".');
        $('nu_user').value=''; $('nu_pass').value=''; if($('nu_newStaff')) $('nu_newStaff').value='';
        if($('userFormCard')) $('userFormCard').style.display='none';
        if($('usersListCard')) $('usersListCard').style.display='';
        loadUsers();
      })
      .withFailureHandler(onFailure)
      .createUser(AUTH.token, u, p, role, channels, staff, managed);
  }

  function resetPwUI(username){
    var np = prompt('Mật khẩu mới cho "'+username+'" (tối thiểu 4 ký tự):');
    if(np===null) return;
    google.script.run
      .withSuccessHandler(function(res){
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Đặt lại mật khẩu thất bại.', true); return; }
        toast('Đã đặt lại mật khẩu cho "'+username+'".');
      })
      .withFailureHandler(onFailure)
      .resetPassword(AUTH.token, username, np);
  }

  function deleteUserUI(username){
    var msg = 'Xoá tài khoản đăng nhập "'+username+'"?\n\n'
      + '• Dữ liệu ca live và lương KHÔNG bị xoá (lưu theo tên Nhân sự).\n'
      + '• Để khôi phục: tạo lại tài khoản và gắn đúng Nhân sự cũ.';
    confirmDialog(msg, function(){
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Xoá tài khoản thất bại.', true); return; }
        toast('Đã xoá tài khoản.');
        loadUsers();
      })
      .withFailureHandler(onFailure)
      .deleteUser(AUTH.token, username);
    }, {title:'Xoá tài khoản', danger:true, okText:'Xoá tài khoản'});
  }

  function importMode(){
    var r = document.querySelector('input[name="importMode"]:checked');
    return r ? r.value : 'times';
  }
  function onImportModeChange(){
    var m = importMode();
    if(m === 'times'){
      $('importHint').innerHTML = 'Dán dữ liệu từ Excel (mỗi dòng 1 ca). Thứ tự cột: <b>Ngày · Tên · Kênh · Vị trí · Bắt đầu · Kết thúc · GMV</b>. Giờ dạng 19:00. Ca qua đêm (vd 22:00→01:00) hệ thống tự hiểu.';
      $('importBox').placeholder = '2026-05-01\tNhân viên Test\tTest\tHost Live\t19:00\t22:00\t10000000\n2026-05-02\tNhân viên Test\tGooby Vietnam\tHost Live\t20:00\t23:30\t7500000';
    } else {
      $('importHint').innerHTML = 'Dán dữ liệu từ Excel (mỗi dòng 1 ca). Thứ tự cột: <b>Ngày · Tên · Kênh · Vị trí · Giờ live · GMV</b>. Giờ live là số (vd 3 hoặc 2.5).';
      $('importBox').placeholder = '2026-05-01\tNhân viên Test\tTest\tHost Live\t3\t10000000\n2026-05-02\tNhân viên Test\tGooby Vietnam\tHost Live\t2.5\t7500000';
    }
  }

  function previewImportUI(){
    var text = ($('importBox').value || '').trim();
    if(!text){ toast('Hãy dán dữ liệu vào ô trước.', true); return; }
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Không đọc được dữ liệu.', true); $('importPreview').style.display='none'; return; }
        renderImportPreview(res);
      })
      .withFailureHandler(function(e){ overlay(false); onFailure(e); })
      .previewImport(AUTH.token, text, importMode());
  }
  function renderImportPreview(res){
    importNameMapping = {}; // reset mỗi lần preview

    // Với mỗi NV mới, tìm gợi ý từ danh sách nhân sự đang có
    var employeesWithSug = [];
    (res.employees || []).forEach(function(e){
      if(e.isNew){
        var sug = findSimilarStaff(e.name, state.staff || []);
        if(sug.length){
          e.suggestions = sug;
          employeesWithSug.push(e);
          // Auto-select gợi ý hàng đầu nếu điểm ≥ 85 (rất giống)
          if(sug[0].score >= 85){
            importNameMapping[e.name] = sug[0].name;
          }
        }
      }
    });

    var h = '<div class="card" style="background:var(--field);box-shadow:none">';
    h += '<b>Xem trước:</b> '+res.valid+' ca hợp lệ'+(res.skipped?(' · '+res.skipped+' dòng lỗi'):'')+'.';
    if(res.dateFrom) h += ' Từ '+fmtDate(res.dateFrom)+' đến '+fmtDate(res.dateTo)+'.';

    // ─── Khối cảnh báo tên gần giống ───
    if(employeesWithSug.length){
      h += '<div class="import-warn">⚠️ <b>'+employeesWithSug.length
         + ' nhân viên "mới" có thể trùng với nhân sự đã có</b> — chọn cách xử lý bên dưới:</div>';
      employeesWithSug.forEach(function(e, idx){
        h += '<div class="import-mapping">';
        h += '<div class="import-mapping-head">"<b>'+esc(e.name)+'</b>" '
           + '<span class="kdim">('+e.count+' ca · '+fmtHours(e.hours)+'h · '+fmtVND(e.gmv)+'đ)</span></div>';
        h += '<div class="import-mapping-body">';
        e.suggestions.forEach(function(sug){
          var checked = (importNameMapping[e.name] === sug.name) ? ' checked' : '';
          var badge, badgeCls;
          if(sug.score >= 95){ badge = 'Chỉ khác dấu'; badgeCls = 'score-exact'; }
          else if(sug.score >= 80){ badge = 'Rất giống'; badgeCls = 'score-high'; }
          else if(sug.score >= 60){ badge = 'Có thể trùng'; badgeCls = 'score-med'; }
          else { badge = 'Ít giống'; badgeCls = 'score-low'; }
          h += '<label class="import-radio">'
             + '<input type="radio" name="map_'+idx+'"'
             + ' data-src="'+esc(e.name)+'"'
             + ' value="'+esc(sug.name)+'"'+checked+'>'
             + '<span>Dùng tên có sẵn: <b>'+esc(sug.name)+'</b></span>'
             + ' <span class="score-badge '+badgeCls+'">'+badge+'</span>'
             + '</label>';
        });
        var keepChecked = importNameMapping[e.name] ? '' : ' checked';
        h += '<label class="import-radio">'
           + '<input type="radio" name="map_'+idx+'"'
           + ' data-src="'+esc(e.name)+'"'
           + ' value=""'+keepChecked+'>'
           + '<span>➕ Tạo nhân sự mới: <b>"'+esc(e.name)+'"</b></span>'
           + '</label>';
        h += '</div></div>';
      });
    }

    // ─── Bảng tổng hợp NV (như cũ) ───
    h += '<div class="table-scroll" style="margin-top:16px"><table><thead><tr><th>Nhân viên</th><th>Số ca</th><th>Giờ</th><th>GMV</th><th>Kênh</th></tr></thead><tbody>';
    (res.employees || []).forEach(function(e){
      var tag = '';
      if(e.isNew){
        // Nếu đã chọn map sang tên có sẵn -> hiện tag "sẽ đổi tên"
        if(importNameMapping[e.name]) tag = ' <span class="day-tag" style="background:#fff3d6;color:#9a6a00">sẽ đổi tên</span>';
        else tag = ' <span class="day-tag day-mini">mới</span>';
      }
      h += '<tr><td>'+esc(e.name)+tag+'</td>'
        + '<td class="num">'+e.count+'</td><td class="num">'+fmtHours(e.hours)+'h</td>'
        + '<td class="num gmv">'+fmtVND(e.gmv)+'</td><td>'+e.channels.map(esc).join(', ')+'</td></tr>';
    });
    h += '</tbody></table></div>';
    if(res.newChannels && res.newChannels.length) h += '<p class="hint" style="margin-top:8px">Kênh mới sẽ được tự thêm: <b>'+res.newChannels.map(esc).join(', ')+'</b></p>';
    if(res.errors && res.errors.length) h += '<p class="hint" style="margin-top:6px;color:var(--pink)">Lỗi bỏ qua: '+res.errors.map(esc).join('; ')+'</p>';
    h += '<p class="hint" style="margin-top:8px">Kiểm tra tên nhân viên đúng dấu, kênh đúng tên — rồi bấm <b>Import dữ liệu</b> để lưu.</p></div>';

    $('importPreview').innerHTML = h;
    $('importPreview').style.display = '';

    // Gắn event cho radio: khi user đổi lựa chọn, cập nhật importNameMapping
    Array.prototype.forEach.call($('importPreview').querySelectorAll('.import-mapping input[type="radio"]'), function(r){
      r.addEventListener('change', function(){
        var src = r.getAttribute('data-src');
        var target = r.value;
        if(target) importNameMapping[src] = target;
        else delete importNameMapping[src];
        // Cập nhật tag "sẽ đổi tên" trong bảng tổng hợp mà không re-render tất cả
        var rows = $('importPreview').querySelectorAll('table tbody tr');
        Array.prototype.forEach.call(rows, function(tr){
          var nameCell = tr.querySelector('td');
          if(!nameCell) return;
          var nameText = nameCell.textContent.replace(/mới|sẽ đổi tên/g, '').trim();
          if(nameText === src){
            // Xoá tag cũ
            var tags = nameCell.querySelectorAll('.day-tag');
            Array.prototype.forEach.call(tags, function(t){ t.remove(); });
            // Thêm tag mới
            if(importNameMapping[src]){
              nameCell.insertAdjacentHTML('beforeend', ' <span class="day-tag" style="background:#fff3d6;color:#9a6a00">sẽ đổi tên</span>');
            } else {
              nameCell.insertAdjacentHTML('beforeend', ' <span class="day-tag day-mini">mới</span>');
            }
          }
        });
      });
    });
  }

  function importShiftsUI(){
    var text = ($('importBox').value || '').trim();
    if(!text){ toast('Hãy dán dữ liệu vào ô trước.', true); return; }
    var mode = importMode();
    var lineCount = text.split(/\r?\n/).filter(function(l){ return l.trim(); }).length;

    // Áp mapping tên nếu user đã chọn trong preview
    var mappingCount = Object.keys(importNameMapping).length;
    var finalText = mappingCount ? applyNameMapping(text, importNameMapping) : text;
    var mappingNote = mappingCount
      ? ('\n\n🔁 Sẽ đổi tên ' + mappingCount + ' nhân viên sang tên có sẵn theo lựa chọn của bạn:\n'
         + Object.keys(importNameMapping).map(function(k){ return '   • "'+k+'" → "'+importNameMapping[k]+'"'; }).join('\n'))
      : '';

    confirmDialog('Import '+lineCount+' dòng dữ liệu lịch sử?\n\nCác ca sẽ được ghi vào lịch sử với ghi chú "Import". Tên nhân viên phải khớp đúng Nhân sự (đúng dấu).' + mappingNote, function(){
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error) || 'Import thất bại.', true); $('importResult').textContent = (res && res.error) || ''; return; }
        var msg = '✓ Đã nhập '+res.imported+' ca.';
        if(res.skipped) msg += ' Bỏ qua '+res.skipped+' dòng lỗi.';
        if(mappingCount) msg += ' 🔁 Đã đổi tên cho '+mappingCount+' nhân viên.';
        $('importResult').textContent = msg + (res.errors && res.errors.length ? (' ('+res.errors.join('; ')+')') : '');
        $('importBox').value = '';
        $('importPreview').style.display = 'none';
        importNameMapping = {}; // reset mapping sau khi import thành công
        toast('Đã import '+res.imported+' ca.');
        loadShifts();
      })
      .withFailureHandler(function(e){ overlay(false); onFailure(e); })
      .importShifts(AUTH.token, finalText, mode);
    }, {title:'Import lịch sử', okText:'Import'});
  }

  /* ===================== CHECK-IN / CHECK-OUT + ẢNH ===================== */
  var ciPhoto = null, coPhoto = null, swPhoto = null, swOn = false;

  // Nén ảnh trên máy trước khi gửi (giảm dung lượng Drive).
  function compressPhoto(file, cb){
    if(!file){ cb(null); return; }
    var reader = new FileReader();
    reader.onload = function(){
      var img = new Image();
      img.onload = function(){
        var max = 900, w = img.width, h = img.height;
        if(w > h && w > max){ h = Math.round(h*max/w); w = max; }
        else if(h >= w && h > max){ w = Math.round(w*max/h); h = max; }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        cb(c.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = function(){ cb(null); };
      img.src = reader.result;
    };
    reader.onerror = function(){ cb(null); };
    reader.readAsDataURL(file);
  }

  function normName(s){
    return String(s||'').trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g,'') // bỏ dấu thanh
      .replace(/đ/g,'d').replace(/\s+/g,' ');
  }

  /* ==================== FUZZY MATCH TÊN NHÂN SỰ (dùng cho preview import) ==================== */
  // Trả điểm 0-100 cho độ giống nhau giữa 2 tên (đã bỏ dấu, thường hoá).
  //  100 = trùng hoàn toàn (chỉ khác dấu/hoa thường)
  //   85 = 1 tên là 1 phần của tên còn lại (VD "Quỳnh Trang" ⊂ "Vũ Ngọc Quỳnh Trang")
  //   55 = chứa nhưng khác biệt kích thước rất lớn (VD "An" ⊂ "Nguyễn Văn An" — dễ nhầm)
  //  <65 = chung 1 số từ (token) — có thể trùng
  //    0 = không liên quan
  function nameSimilarity(a, b){
    var na = normName(a), nb = normName(b);
    if(!na || !nb || na === nb && a === b) return 0; // 100% khớp cả dấu = đã match trước, bỏ qua
    if(na === nb) return 100; // chỉ khác dấu/hoa thường
    if(nb.indexOf(na) >= 0 || na.indexOf(nb) >= 0){
      var shorter = Math.min(na.length, nb.length);
      var longer = Math.max(na.length, nb.length);
      return (shorter / longer < 0.3) ? 55 : 85;
    }
    var tokensA = na.split(' ').filter(function(t){ return t.length > 1; });
    var tokensB = nb.split(' ').filter(function(t){ return t.length > 1; });
    if(!tokensA.length || !tokensB.length) return 0;
    var common = tokensA.filter(function(t){ return tokensB.indexOf(t) >= 0; });
    if(!common.length) return 0;
    var maxLen = Math.max(tokensA.length, tokensB.length);
    return Math.round((common.length / maxLen) * 65);
  }

  // Tìm nhân sự có sẵn giống với "newName". Trả top 3 gợi ý (đã sort theo điểm giảm dần).
  function findSimilarStaff(newName, existingList){
    var results = [];
    (existingList || []).forEach(function(existing){
      var score = nameSimilarity(newName, existing);
      if(score >= 50) results.push({ name: existing, score: score });
    });
    results.sort(function(a, b){ return b.score - a.score; });
    return results.slice(0, 3);
  }

  // Áp mapping tên vào text đã dán: đổi tên cột 2 (Tên nhân viên) sang tên mới trước khi gửi backend.
  function applyNameMapping(text, mapping){
    if(!mapping || !Object.keys(mapping).length) return text;
    var lines = text.split(/\r?\n/);
    var out = lines.map(function(line){
      var trimmed = line.trim();
      if(!trimmed) return line;
      var isTab = trimmed.indexOf('\t') >= 0;
      var cols = isTab ? trimmed.split('\t') : trimmed.split(',');
      if(cols.length < 2) return line;
      var origName = String(cols[1]).trim();
      if(mapping[origName]){
        cols[1] = mapping[origName];
        return cols.join(isTab ? '\t' : ',');
      }
      return line;
    });
    return out.join('\n');
  }

  // State cho mapping đang chọn trong preview: { "Tên_trong_file": "Tên_có_sẵn_trong_hệ_thống" }
  var importNameMapping = {};
  function myOpenShift(){
    // QUAN TRỌNG: với Lead Live, state.records có cả ca người khác trong kênh quản lý.
    // Chỉ nhận ca đang mở ĐÚNG TÊN mình (khớp bỏ dấu), KHÔNG vớ ca người khác.
    var nm = normName(AUTH.staff);
    if(!nm) return null;
    var all = state.records.concat(state.ownShifts||[]);
    for(var i=0;i<all.length;i++){
      var r = all[i];
      if(r.open && normName(r.name) === nm) return r;
    }
    return null;
  }

  function renderCheckCard(){
    // Nhân viên có thể check-in vào bất kỳ kênh nào; kênh sẽ tự được ghi vào tài khoản.
    // Nhân viên & Lead Live có thể check-in vào bất kỳ kênh nào (làm việc ở kênh khác kênh quản lý)
    if($('ci_channel')){
      var allowed = state.clockChannels || state.channels;
      var opts = '<option value="">— Chọn kênh —</option>' +
        allowed.map(function(n){ return '<option value="'+esc(n)+'">'+esc(n)+'</option>'; }).join('');
      var cur = $('ci_channel').value;
      $('ci_channel').innerHTML = opts;
      if(allowed.indexOf(cur) >= 0) $('ci_channel').value = cur;
    }
    var open = myOpenShift();
    if(open){
      $('checkInForm').style.display = 'none';
      $('checkOutForm').style.display = '';
      $('checkTitle').textContent = 'Đang trong ca';
      $('checkHint').textContent = 'Bạn đã check-in. Khi kết thúc, nhập GMV cuối ca và chụp ảnh để check-out.';
      $('ci_openInfo').innerHTML = 'Bắt đầu lúc <b>'+esc(open.start)+'</b> · Kênh <b>'+esc(open.channel)+'</b> · Vị trí <b>'+esc(open.position)+'</b><br>GMV đầu ca: <b>'+fmtVND(open.gmvStart)+'đ</b>';
      if($('checkOutForm').getAttribute('data-id') !== open.id) resetSwitch_();
      $('checkOutForm').setAttribute('data-id', open.id);
      renderSwitch_(open);
    } else {
      $('checkInForm').style.display = '';
      $('checkOutForm').style.display = 'none';
      $('checkTitle').textContent = 'Bắt đầu ca live';
      $('checkHint').textContent = 'Chọn kênh, vị trí, nhập GMV đầu ca và chụp ảnh để check-in.';
    }
  }

  function setCheckLoading(btnId, on){ var b=$(btnId); if(b){ b.classList.toggle('loading', !!on); b.disabled = !!on; } }

  /* ----- Popup kênh đang làm (nhân viên tự chọn) ----- */
  var _channelSetupShown = false;
  function openChannelSetup(){
    var checked = {};
    (AUTH.channels||[]).forEach(function(c){ checked[c] = true; });
    $('cm_list').innerHTML = state.channels.length ? state.channels.map(function(c){
      return '<label class="chk"><input type="checkbox" value="'+esc(c)+'"'+(checked[c]?' checked':'')+'> '+esc(c)+'</label>';
    }).join('') : '<div style="color:var(--text-faint)">Chưa có kênh nào trong hệ thống.</div>';
    $('channelModal').style.display = 'flex';
  }
  function closeChannelSetup(){ $('channelModal').style.display = 'none'; }
  function saveMyChannels(){
    var chans = [];
    Array.prototype.forEach.call($('cm_list').querySelectorAll('input:checked'), function(i){ chans.push(i.value); });
    overlay(true);
    google.script.run
      .withSuccessHandler(function(res){
        overlay(false);
        if(authGate(res)) return;
        if(!res || !res.success){ toast((res && res.error)||'Lưu kênh thất bại.', true); return; }
        AUTH.channels = res.channels || chans;
        closeChannelSetup();
        renderCheckCard();
        toast('Đã lưu kênh đang làm.');
      })
      .withFailureHandler(function(e){ overlay(false); onFailure(e); })
      .setMyChannels(AUTH.token, chans);
  }
  function maybeShowChannelSetup(){
    if(_channelSetupShown) return;
    if(AUTH.role === 'staff' && AUTH.firstLogin && state.channels.length){
      _channelSetupShown = true;
      setTimeout(openChannelSetup, 400);
    }
  }

  function doCheckIn(confirmGmv){
    if(!ciPhoto){ toast('Vui lòng chụp ảnh đầu ca.', true); return; }
    var rec = { channel:$('ci_channel').value, position:$('ci_position').value, gmvStart: parseVND($('ci_gmv').value) };
    if(confirmGmv === true) rec.confirmGmv = true;
    if(!rec.channel){ toast('Vui lòng chọn kênh.', true); return; }
    setCheckLoading('checkInBtn', true);
    google.script.run
      .withSuccessHandler(function(res){
        setCheckLoading('checkInBtn', false);
        if(authGate(res)) return;
        if(res && res.needConfirm){
          if(window.confirm('⚠ ' + res.warn + '\n\nBấm OK nếu số bạn nhập ĐÚNG và muốn lưu.\nBấm Hủy để kiểm tra lại số đồng hồ.')) doCheckIn(true);
          return;
        }
        if(!res || !res.success){ toast((res && res.error) || 'Check-in thất bại.', true); return; }
        if(res.channels) AUTH.channels = res.channels; // tự ghi nhận kênh vào tài khoản
        toast('Đã check-in. Chúc ca live bùng nổ!');
        ciPhoto = null; $('ci_gmv').value=''; $('ci_preview').style.display='none'; $('ci_photo').value='';
        loadShifts();
      })
      .withFailureHandler(onFailure)
      .checkIn(AUTH.token, rec, ciPhoto);
  }

  /* ----- Chuyển kênh / vị trí không cần check-out: ca cũ kết thúc và ca mới bắt đầu ở cùng 1 mốc giờ ----- */
  function resetSwitch_(){
    swOn = false; swPhoto = null; coPhoto = null;
    ['sw_gmv','sw_photo','co_gmv','co_photo'].forEach(function(id){ $(id).value = ''; });
    ['sw_preview','co_preview'].forEach(function(id){ $(id).style.display = 'none'; });
    ['sw_photoBtn','co_photoBtn'].forEach(function(id){ $(id).textContent = '📷 Chụp ảnh'; });
    $('sw_channel').value = ''; $('sw_position').value = '';
  }
  function renderSwitch_(open){
    open = open || myOpenShift(); if(!open) return;
    var sel = $('sw_channel'), cur = sel.value;
    sel.innerHTML = '<option value="">— Chọn kênh —</option>'+(state.clockChannels||state.channels||[]).map(function(c){ return '<option value="'+esc(c)+'">'+esc(c)+(c===open.channel?' (kênh đang làm)':'')+'</option>'; }).join('');
    sel.value = cur; if(!$('sw_position').value) $('sw_position').value = open.position;
    var same = swOn && sel.value === open.channel;
    $('swBox').style.display = swOn ? '' : 'none';
    $('sw_new').style.display = same ? 'none' : '';
    $('sw_same').style.display = same ? '' : 'none';
    $('co_gmvLbl').textContent = swOn ? 'GMV cuối của kênh '+open.channel : 'GMV cuối ca';
    $('co_photoLbl').textContent = swOn ? 'Ảnh GMV cuối của kênh '+open.channel+' (bắt buộc)' : 'Ảnh cuối ca (bắt buộc)';
    $('checkOutBtn').lastElementChild.textContent = swOn ? 'Chuyển kênh, làm tiếp' : 'Check-out (kết thúc ca)';
    $('swToggle').textContent = swOn ? 'Quay lại check-out' : '🔁 Chuyển kênh / vị trí (không cần check-out)';
    $('checkTitle').textContent = swOn ? 'Chuyển kênh / vị trí' : 'Đang trong ca';
    $('checkHint').textContent = swOn ? 'Giờ của kênh cũ và kênh mới nối liền nhau nên không bị mất giờ làm.' : 'Bạn đã check-in. Khi kết thúc, nhập GMV cuối ca và chụp ảnh để check-out.';
  }
  function doSwitch(confirmGmv){
    var open = myOpenShift(); if(!open) return;
    var rec = { channel:$('sw_channel').value, position:$('sw_position').value, gmvEnd:parseVND($('co_gmv').value), gmvStart:parseVND($('sw_gmv').value) }, same = rec.channel === open.channel;
    if(confirmGmv === true) rec.confirmGmv = true;
    if(!$('co_gmv').value.trim()){ toast('Nhập GMV cuối của kênh '+open.channel+'.', true); return; }
    if(!coPhoto){ toast('Chụp ảnh GMV cuối của kênh '+open.channel+'.', true); return; }
    if(!rec.channel){ toast('Chọn kênh mới.', true); return; }
    if(same && rec.position === open.position){ toast('Kênh và vị trí mới đang giống ca hiện tại.', true); return; }
    if(!same && !$('sw_gmv').value.trim()){ toast('Nhập GMV đầu của kênh '+rec.channel+' (chưa có thì nhập 0).', true); return; }
    if(!same && !swPhoto){ toast('Chụp ảnh GMV đầu của kênh '+rec.channel+'.', true); return; }
    setCheckLoading('checkOutBtn', true);
    google.script.run
      .withSuccessHandler(function(res){
        setCheckLoading('checkOutBtn', false);
        if(authGate(res)) return;
        if(res && res.needConfirm){
          if(window.confirm('⚠ ' + res.warn + '\n\nBấm OK nếu số bạn nhập ĐÚNG và muốn lưu.\nBấm Hủy để kiểm tra lại số đồng hồ.')) doSwitch(true);
          return;
        }
        if(!res || !res.success){ toast((res && res.error) || 'Chuyển kênh thất bại.', true); return; }
        if(res.channels) AUTH.channels = res.channels;
        toast('Đã chuyển sang '+rec.channel+' từ '+res.at+'. Làm tiếp nhé!');
        resetSwitch_(); loadShifts();
      })
      .withFailureHandler(function(e){ setCheckLoading('checkOutBtn', false); onFailure(e); })
      .switchChannel(AUTH.token, open.id, rec, coPhoto, same ? '' : swPhoto);
  }

  function doCheckOut(confirmGmv){
    if(swOn){ doSwitch(); return; }
    if(!coPhoto){ toast('Vui lòng chụp ảnh cuối ca.', true); return; }
    var id = $('checkOutForm').getAttribute('data-id');
    var gmvEnd = parseVND($('co_gmv').value);
    setCheckLoading('checkOutBtn', true);
    google.script.run
      .withSuccessHandler(function(res){
        setCheckLoading('checkOutBtn', false);
        if(authGate(res)) return;
        if(res && res.needConfirm){
          if(window.confirm('⚠ ' + res.warn + '\n\nBấm OK nếu số bạn nhập ĐÚNG và muốn lưu.\nBấm Hủy để kiểm tra lại số đồng hồ.')) doCheckOut(true);
          return;
        }
        if(!res || !res.success){ toast((res && res.error) || 'Check-out thất bại.', true); return; }
        toast('Đã check-out. Cảm ơn bạn!');
        coPhoto = null; $('co_gmv').value=''; $('co_preview').style.display='none'; $('co_photo').value='';
        loadShifts();
      })
      .withFailureHandler(onFailure)
      .checkOut(AUTH.token, id, gmvEnd, coPhoto, confirmGmv === true);
  }

  // Xem ảnh chấm công của 1 ca
  function viewPhotos(shiftId, hasStart, hasEnd){
    $('photoModal').style.display = 'flex';
    $('photoModalBody').innerHTML = '<div class="muted">Đang tải ảnh…</div>';
    var html = '';
    var pending = (hasStart?1:0) + (hasEnd?1:0);
    if(!pending){ $('photoModalBody').innerHTML = '<div class="muted">Ca này chưa có ảnh.</div>'; return; }
    var parts = { start:null, end:null };
    function done(){
      pending--;
      if(pending > 0) return;
      var out = '';
      if(parts.start) out += '<div class="photo-block"><div class="photo-cap">Ảnh đầu ca</div>'+parts.start+'</div>';
      if(parts.end)   out += '<div class="photo-block"><div class="photo-cap">Ảnh cuối ca</div>'+parts.end+'</div>';
      $('photoModalBody').innerHTML = out || '<div class="muted">Không tải được ảnh.</div>';
    }
    function fetchOne(which){
      google.script.run
        .withSuccessHandler(function(res){
          if(res && res.success){ parts[which] = '<img src="'+res.data+'" class="photo-full">'; }
          else { parts[which] = '<div class="muted">'+((res && res.error) || 'Không tải được ảnh')+'</div>'; }
          done();
        })
        .withFailureHandler(function(){ parts[which] = '<div class="muted">Lỗi tải ảnh.</div>'; done(); })
        .getShiftPhoto(AUTH.token, shiftId, which);
    }
    if(hasStart) fetchOne('start');
    if(hasEnd) fetchOne('end');
  }

  function tickClock(){
    var now = new Date();
    $('liveClock').textContent = now.toLocaleTimeString('vi-VN', {hour:'2-digit', minute:'2-digit'});
    $('liveDate').textContent = now.toLocaleDateString('vi-VN', {weekday:'long', day:'numeric', month:'numeric', year:'numeric'});
  }

  /* ----------------- Khởi tạo ----------------- */
  window.addEventListener('DOMContentLoaded', function(){
    $('f_date').value = new Date().toISOString().slice(0,10);
    tickClock(); setInterval(tickClock, 1000);

    $('f_start').addEventListener('input', updateDuration);
    $('f_end').addEventListener('input', updateDuration);
    $('f_nameSelect').addEventListener('change', function(){
      var isNew = this.value === '__new__';
      $('f_nameNew').style.display = isNew ? 'block' : 'none';
      if(isNew){ $('f_nameNew').value=''; $('f_nameNew').focus(); }
    });
    $('saveBtn').addEventListener('click', submitForm);
    $('cancelBtn').addEventListener('click', resetForm);
    $('exportBtn').addEventListener('click', exportXLSX);
    $('addStaffBtn').addEventListener('click', addStaffUI);
    $('s_name').addEventListener('keydown', function(e){ if(e.key === 'Enter') addStaffUI(); });
    if($('s_code')) $('s_code').addEventListener('keydown', function(e){ if(e.key === 'Enter') addStaffUI(); });
    if($('staffSearch')) $('staffSearch').addEventListener('input', renderStaffList);
    $('addChannelBtn').addEventListener('click', addChannelUI);
    $('c_name').addEventListener('keydown', function(e){ if(e.key === 'Enter') addChannelUI(); });
    if($('importBtn')) $('importBtn').addEventListener('click', importShiftsUI);
    if($('importPreviewBtn')) $('importPreviewBtn').addEventListener('click', previewImportUI);
    Array.prototype.forEach.call(document.querySelectorAll('input[name="importMode"]'), function(r){
      r.addEventListener('change', function(){ onImportModeChange(); if($('importPreview')) $('importPreview').style.display='none'; });
    });
    if($('importHint')) onImportModeChange();
    function onHistFilterChange_(){ state.histDays = 14; renderAll(); }
    $('filterChannel').addEventListener('change', onHistFilterChange_);
    $('filterName').addEventListener('input', onHistFilterChange_);
    $('filterName').addEventListener('keydown', function(e){ // Enter khi gõ đúng 1 mã ca: mở luôn thẻ ca
      if(e.key!=='Enter' || !codeQuery_(this.value)) return; var x = getFiltered(); if(x.length===1) openShiftCard(x[0].id);
    });
    document.addEventListener('click', function(e){ var b = e.target.closest && e.target.closest('[data-code]'); if(b){ e.preventDefault(); openShiftCard(b.getAttribute('data-code')); } });
    $('dm_close').addEventListener('click', closeShiftCard);
    $('dm_save').addEventListener('click', saveShiftCard);
    $('dm_del').addEventListener('click', function(){ if(_shiftOpen) removeShift(_shiftOpen); });
    $('dm_copy').addEventListener('click', function(){ if(_shiftOpen) copyCode_(_shiftOpen); });
    $('dm_photo').addEventListener('click', function(){ var r = findShift_(_shiftOpen); if(r) viewPhotos(r.id, r.hasStartPhoto, r.hasEndPhoto); });
    $('shiftModal').addEventListener('click', function(e){ if(e.target === $('shiftModal')) closeShiftCard(); });
    ['dm_gmvStart','dm_gmvEnd'].forEach(function(id){ $(id).addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); }); });
    $('f_gmvStart').addEventListener('input', updateGmv);
    $('f_gmvEnd').addEventListener('input', updateGmv);
    $('f_gmvStart').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
    $('f_gmvEnd').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });

    // Bấm vào ô ngày/giờ là mở ngay bộ chọn (không cần bấm icon)
    ['f_date','f_start','f_end','filterFrom','filterTo','ovFrom','ovTo','alFrom','alTo','payFrom','payTo'].forEach(function(id){
      var el = $(id); if(!el) return;
      function open(){ try { el.showPicker(); } catch(e){} }
      el.addEventListener('focus', open);
      el.addEventListener('click', open);
    });

    // Bộ lọc kỳ: hiện ô từ/đến khi chọn "Khoảng tuỳ chọn"
    function bindPeriod(selId, fromId, toId, onChange){
      function toggle(){
        var c = $(selId).value === 'custom';
        $(fromId).style.display = c ? '' : 'none';
        $(toId).style.display = c ? '' : 'none';
      }
      $(selId).addEventListener('change', function(){ toggle(); onChange(); });
      $(fromId).addEventListener('change', onChange);
      $(toId).addEventListener('change', onChange);
      toggle();
    }
    bindPeriod('filterPeriod','filterFrom','filterTo', onHistFilterChange_);
    bindPeriod('ovPeriod','ovFrom','ovTo', renderOverview);
    bindPeriod('alPeriod','alFrom','alTo', renderAlerts);
    bindAlerts_();
    if($('alChannel')) $('alChannel').addEventListener('change', renderAlerts);
    if($('alTkFile')) $('alTkFile').addEventListener('change', function(){ tkFile_(this.files && this.files[0]); });
    if($('alMinOverlap')) $('alMinOverlap').addEventListener('change', renderAlerts);
    if($('ovChannel')) $('ovChannel').addEventListener('change', renderOverview);
    if($('ovDayTypeFilter')) $('ovDayTypeFilter').addEventListener('change', renderOverview);

    // Chuyển tab (theo quyền)
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function(btn){
      btn.addEventListener('click', function(){ showTab(btn.getAttribute('data-tab')); });
    });

    // Cập nhật "đã live bao lâu" mỗi 60 giây (chỉ khi có ca đang live)
    setInterval(function(){
      if(state.records && state.records.some(function(r){ return r.open; })) renderLiveNow();
    }, 60000);

    // Sự kiện đăng nhập / tài khoản
    $('lg_btn').addEventListener('click', doLogin);
    $('lg_pass').addEventListener('keydown', function(e){ if(e.key === 'Enter') doLogin(); });
    if($('lg_passToggle')) $('lg_passToggle').addEventListener('click', function(){
      var inp = $('lg_pass'), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      this.textContent = show ? '🙈' : '👁';
      this.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Xem mật khẩu');
      inp.focus();
    });
    $('logoutBtn').addEventListener('click', function(){ doLogout(false); });
    $('changePwBtn').addEventListener('click', changeMyPasswordUI);
    if($('nu_role')) $('nu_role').addEventListener('change', onRoleChange);
    if($('nu_createBtn')) $('nu_createBtn').addEventListener('click', submitUserForm);
    if($('nu_cancelBtn')) $('nu_cancelBtn').addEventListener('click', cancelEditUser);
    if($('toggleCreateUser')) $('toggleCreateUser').addEventListener('click', openCreateUserForm);
    if($('userSearch')) $('userSearch').addEventListener('input', renderUsers);

    // Check-in / check-out + chụp ảnh
    if($('ci_photoBtn')){
      $('ci_photoBtn').addEventListener('click', function(){ $('ci_photo').click(); });
      $('ci_photo').addEventListener('change', function(e){
        compressPhoto(e.target.files[0], function(d){
          ciPhoto = d;
          if(d){ $('ci_preview').src = d; $('ci_preview').style.display = ''; $('ci_photoBtn').textContent = '📷 Chụp lại'; }
        });
      });
      $('co_photoBtn').addEventListener('click', function(){ $('co_photo').click(); });
      $('co_photo').addEventListener('change', function(e){
        compressPhoto(e.target.files[0], function(d){
          coPhoto = d;
          if(d){ $('co_preview').src = d; $('co_preview').style.display = ''; $('co_photoBtn').textContent = '📷 Chụp lại'; }
        });
      });
      $('sw_photoBtn').addEventListener('click', function(){ $('sw_photo').click(); });
      $('sw_photo').addEventListener('change', function(e){
        compressPhoto(e.target.files[0], function(d){
          swPhoto = d;
          if(d){ $('sw_preview').src = d; $('sw_preview').style.display = ''; $('sw_photoBtn').textContent = '📷 Chụp lại'; }
        });
      });
      $('swToggle').addEventListener('click', function(){ swOn = !swOn; renderSwitch_(); });
      $('sw_channel').addEventListener('change', function(){ renderSwitch_(); });
      $('sw_gmv').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
      $('checkInBtn').addEventListener('click', doCheckIn);
      $('checkOutBtn').addEventListener('click', doCheckOut);
      $('ci_gmv').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
      $('co_gmv').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
    }
    if($('photoModalClose')) $('photoModalClose').addEventListener('click', function(){ $('photoModal').style.display = 'none'; });
    if($('confirmOk')) $('confirmOk').addEventListener('click', function(){ var cb=_confirmCb; closeConfirm(); if(cb) cb(); });
    if($('confirmCancel')) $('confirmCancel').addEventListener('click', closeConfirm);
    if($('cm_save')) $('cm_save').addEventListener('click', saveMyChannels);
    if($('cm_cancel')) $('cm_cancel').addEventListener('click', closeChannelSetup);
    if($('channelModal')) $('channelModal').addEventListener('click', function(e){ if(e.target === $('channelModal')) closeChannelSetup(); });
    if($('confirmModal')) $('confirmModal').addEventListener('click', function(e){ if(e.target === $('confirmModal')) closeConfirm(); });
    if($('photoModal')) $('photoModal').addEventListener('click', function(e){ if(e.target === $('photoModal')) $('photoModal').style.display = 'none'; });
    if($('rq_submit')) $('rq_submit').addEventListener('click', submitReqForm);
    ['rq_start','rq_outDate','rq_end'].forEach(function(id){ $(id).addEventListener('input', rqRefresh_); $(id).addEventListener('change', rqRefresh_); });
    ['dm_date','dm_start','dm_end'].forEach(function(id){ $(id).addEventListener('input', dmDur_); $(id).addEventListener('change', dmDur_); });
    if($('rq_gmvStart')) $('rq_gmvStart').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
    if($('rq_gmvEnd')) $('rq_gmvEnd').addEventListener('blur', function(e){ if(e.target.value) e.target.value = fmtVND(parseVND(e.target.value)); });
    if($('rq_cancel')) $('rq_cancel').addEventListener('click', closeReqForm);
    if($('rq_cancel2')) $('rq_cancel2').addEventListener('click', closeReqForm);
    if($('reqModal')) $('reqModal').addEventListener('click', function(e){ if(e.target === $('reqModal')) closeReqForm(); });
    if($('rj_confirm')) $('rj_confirm').addEventListener('click', submitReject);
    if($('rj_cancel')) $('rj_cancel').addEventListener('click', closeRejectModal);
    if($('rejectModal')) $('rejectModal').addEventListener('click', function(e){ if(e.target === $('rejectModal')) closeRejectModal(); });

    // Bảng lương V2
    document.addEventListener('input', function(e){
      var t = e.target;
      if(t && t.classList && t.classList.contains('numfmt')){
        var d = t.value.replace(/\D/g,'');
        t.value = d ? d.replace(/\B(?=(\d{3})+(?!\d))/g,'.') : '';
      }
    });
    document.addEventListener('input', function(e){ if(e.target && e.target.closest && e.target.closest('#payResult')) state.payDirty = true; });
    if($('payCalcBtn')) $('payCalcBtn').addEventListener('click', function(){ updateAndCalc(); });
    if($('payExportBtn')) $('payExportBtn').addEventListener('click', exportPayrollXlsxUI);
    if($('payLockBtn')) $('payLockBtn').addEventListener('click', lockPayrollMonthUI);
    bindReqTable_();
    if($('ovStaffPos')) $('ovStaffPos').addEventListener('click', function(e){ var b = e.target.closest('[data-pos]'); if(b){ OVS.pos = b.getAttribute('data-pos'); renderOvStaff_(); } });
    if($('ovStaffQ')) $('ovStaffQ').addEventListener('input', function(){ OVS.q = this.value.trim(); renderOvStaff_(); });
    if($('payChannelFilterBtn')) $('payChannelFilterBtn').addEventListener('click', function(e){
      e.stopPropagation();
      var menu = $('payChannelFilterMenu'); if(!menu) return;
      var open = menu.style.display === 'none'; menu.style.display = open ? '' : 'none'; this.setAttribute('aria-expanded', open);
    });
    document.addEventListener('click', function(e){
      var wrap = $('payChannelFilter');
      if(wrap && document.contains(e.target) && !wrap.contains(e.target) && !(e.target.closest && e.target.closest('#confirmModal')) && $('payChannelFilterMenu')){
        $('payChannelFilterMenu').style.display = 'none'; $('payChannelFilterBtn').setAttribute('aria-expanded', false);
      }
    });
    document.addEventListener('keydown', function(e){ if(e.key==='Escape' && $('payChannelFilterMenu') && $('payChannelFilterMenu').style.display !== 'none' && $('confirmModal').style.display !== 'flex'){ $('payChannelFilterMenu').style.display='none'; $('payChannelFilterBtn').setAttribute('aria-expanded', false); $('payChannelFilterBtn').focus(); } });
    if($('payUnlockBtn')) $('payUnlockBtn').addEventListener('click', unlockPayrollMonthUI);
    if($('payMonth')) $('payMonth').addEventListener('change', calcPayroll);
    bindFixed_();
    if($('fs_addBtn')) $('fs_addBtn').addEventListener('click', addFixedStaffUI);
    if($('fs_name')) $('fs_name').addEventListener('keydown', function(e){ if(e.key==='Enter') addFixedStaffUI(); });
    if($('fs_search')) $('fs_search').addEventListener('input', renderFixedStaffListFiltered);
    Array.prototype.forEach.call(document.querySelectorAll('.pay-subtab'), function(b){
      b.addEventListener('click', function(){
        var v = b.getAttribute('data-payview'); setPayView(v);
        if(v==='result' && !state.payCache && !state.payDirty) calcPayroll({silent:true}); // vừa sửa cấu hình -> tính lại
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.ck-tab'), function(b){ b.addEventListener('click', function(){ setCkPane(b.getAttribute('data-pane')); }); });

    // Bootstrap: thử khôi phục phiên từ token đã lưu
    var saved = null;
    try { saved = localStorage.getItem('eaz_token'); } catch(e){}
    if(saved){
      AUTH.token = saved;
      google.script.run
        .withSuccessHandler(function(res){
          if(res && res.success){ applyAuth({ role:res.role, channel:res.channel, staff:res.staff, username:res.username }); startApp(); }
          else { doLogout(false); }
        })
        .withFailureHandler(function(){ showLogin(''); })
        .whoami(saved);
    } else {
      showLogin('');
    }
  });
