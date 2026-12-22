let miniLoaderCount = 0;
    function showMiniLoader() {
      miniLoaderCount++;
      const el = document.getElementById('uok-mini-loader');
      if (el) el.classList.remove('hidden');
    }
    function hideMiniLoader() {
      miniLoaderCount = Math.max(0, miniLoaderCount - 1);
      if (miniLoaderCount === 0) {
        const el = document.getElementById('uok-mini-loader');
        if (el) el.classList.add('hidden');
      }
    }

    let appState = {
      selectedDepartment: "",
      researchList: [],
      committeeMembers: [],
      currentReportId: "",
      scriptUrl: (function() {
        const defaultUrl = "https://uok-research-integrity-api.uok-physplan.workers.dev";
        const stored = localStorage.getItem('uok_script_url');
        if (!stored || stored !== defaultUrl) {
          localStorage.setItem('uok_script_url', defaultUrl);
          return defaultUrl;
        }
        return stored;
      })(),
      college: null,
      sessionToken: "",
      archiveData: []
    };

    function getCollegeArchiveKey() {
      if (!appState.college || !appState.college.id) return null;
      return `uok_reports_archive_${sanitizeId(appState.college.id)}`;
    }

    document.addEventListener("DOMContentLoaded", () => {
      checkPortalAuth();

      const now = new Date();
      const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const publishInput = document.getElementById("input-publish-date");
      if (publishInput) publishInput.value = currentMonthStr;

      if (appState.scriptUrl) {
        document.getElementById("setting-script-url").value = appState.scriptUrl;
      }

      renderCommitteeMembers();

      populateIasjDatalist();

      loadLocalCatalogCache();

      if (appState.scriptUrl) {
        fetchCatalogUpdates(true);
      }

      populateIasjSelect();

      const catSelectElem = document.getElementById("input-journal-category");
      if (catSelectElem) {
        catSelectElem.addEventListener("change", handleJournalCategoryChange);
      }

      const iasjFilterInput = document.getElementById("iasj-search-filter");
      if (iasjFilterInput) {
        iasjFilterInput.addEventListener("input", (e) => {
          populateIasjSelect(e.target.value);
          toggleIasjDropdown(true);
        });
        iasjFilterInput.addEventListener("focus", () => {
          toggleIasjDropdown(true);
        });
      }

      const iasjListElem = document.getElementById("iasj-dropdown-list");
      if (iasjListElem) {
        iasjListElem.addEventListener("click", (e) => {
          const btn = e.target.closest("button[data-ar]");
          if (btn) {
            chooseIasjJournal(btn.getAttribute("data-ar"));
          }
        });
      }

      document.addEventListener("click", (e) => {
        const wrapper = document.getElementById("wrapper-journal-select");
        if (wrapper && !wrapper.contains(e.target)) {
          toggleIasjDropdown(false);
        }
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") toggleIasjDropdown(false);
      });

      const journalInput = document.getElementById("input-journal");
      if (journalInput) {
        journalInput.addEventListener("input", () => {
          const val = journalInput.value.trim();
          updatePredatoryInputAlert(val, "journal-predatory-alert", "journal-predatory-alert-text", "المجلة");
          if (citeScoreLookupTimer) clearTimeout(citeScoreLookupTimer);
          citeScoreLookupTimer = setTimeout(() => {
            syncCiteScoreFromApi();
          }, 700);
        });
        journalInput.addEventListener("blur", () => {
          if (citeScoreLookupTimer) clearTimeout(citeScoreLookupTimer);
          syncCiteScoreFromApi();
        });
        journalInput.addEventListener("change", () => {
          if (citeScoreLookupTimer) clearTimeout(citeScoreLookupTimer);
          syncCiteScoreFromApi();
        });
      }

      const publisherInput = document.getElementById("input-publisher");
      if (publisherInput) {
        publisherInput.addEventListener("input", () => {
          updatePredatoryInputAlert(publisherInput.value.trim(), "publisher-predatory-alert", "publisher-predatory-alert-text", "دار النشر");
        });
      }

      const citeScoreInput = document.getElementById("input-citescore");
      if (citeScoreInput) {
        citeScoreInput.addEventListener("change", () => syncCiteScoreFromApi());
        citeScoreInput.addEventListener("blur", () => syncCiteScoreFromApi());
      }
    });

    function populateIasjDatalist() {
      const datalist = document.getElementById('iasj-journals-datalist');
      if (!datalist || typeof IASJ_MASTER_JOURNALS === 'undefined') return;
      datalist.innerHTML = IASJ_MASTER_JOURNALS.map(j => `<option value="${escapeHtml(j.ar)}">${escapeHtml(j.en)}</option>`).join('');
    }

    function updateIasjTriggerLabel(count) {
      const selectElem = document.getElementById("input-journal-select");
      const labelElem = document.getElementById("iasj-dropdown-label");
      if (!labelElem) return;
      const val = selectElem ? selectElem.value.trim() : '';
      if (val) {
        labelElem.textContent = val;
        labelElem.classList.remove("text-slate-500");
        labelElem.classList.add("text-slate-900", "font-semibold");
      } else {
        const total = typeof count === 'number' ? count : (typeof IASJ_MASTER_JOURNALS !== 'undefined' ? IASJ_MASTER_JOURNALS.length : 0);
        labelElem.textContent = `-- اختر المجلة من قائمة المجلات العراقية (${total} مجلة) --`;
        labelElem.classList.add("text-slate-500");
        labelElem.classList.remove("text-slate-900", "font-semibold");
      }
    }

    function toggleIasjDropdown(forceOpen) {
      const panel = document.getElementById("iasj-dropdown-panel");
      const trigger = document.getElementById("iasj-dropdown-trigger");
      const chevron = document.getElementById("iasj-dropdown-chevron");
      if (!panel || !trigger) return;

      const shouldOpen = (typeof forceOpen === 'boolean') ? forceOpen : panel.classList.contains("hidden");
      if (!shouldOpen) {
        panel.classList.add("hidden");
        if (chevron) chevron.classList.remove("rotate-180");
        return;
      }

      panel.classList.remove("hidden");
      if (chevron) chevron.classList.add("rotate-180");

      const listElem = document.getElementById("iasj-dropdown-list");
      const trigRect = trigger.getBoundingClientRect();
      if (listElem) {
        const availBelow = window.innerHeight - trigRect.bottom - 20;
        listElem.style.maxHeight = `${Math.min(288, Math.max(180, availBelow))}px`;
      }

      // Clamp horizontally so the dropdown never clips past viewport edges
      panel.style.left = "0";
      panel.style.right = "auto";
      const rect = panel.getBoundingClientRect();
      if (rect.right > window.innerWidth - 12) {
        panel.style.left = "auto";
        panel.style.right = "0";
        const rect2 = panel.getBoundingClientRect();
        if (rect2.left < 12) {
          panel.style.right = `${Math.round(rect2.left - 12)}px`;
        }
      } else if (rect.left < 12) {
        panel.style.left = `${Math.round(12 - rect.left)}px`;
      }
    }

    function chooseIasjJournal(journalName, keepClosed = false) {
      const selectElem = document.getElementById("input-journal-select");
      const textInput = document.getElementById("input-journal");
      if (selectElem) selectElem.value = journalName || '';
      if (textInput) textInput.value = journalName || '';
      const filterInput = document.getElementById("iasj-search-filter");
      populateIasjSelect(filterInput ? filterInput.value : '');
      if (!keepClosed) toggleIasjDropdown(false);
    }

    function populateIasjSelect(filterText = '') {
      const selectElem = document.getElementById("input-journal-select");
      const listElem = document.getElementById("iasj-dropdown-list");
      const countElem = document.getElementById("iasj-filter-count");
      if (!selectElem || !listElem || typeof IASJ_MASTER_JOURNALS === 'undefined') return;

      const currentVal = selectElem.value;
      const q = (filterText || '').trim().toLowerCase();

      let filtered = IASJ_MASTER_JOURNALS;
      if (q) {
        filtered = IASJ_MASTER_JOURNALS.filter(j => {
          const ar = (j.ar || '').toLowerCase();
          const en = (j.en || '').toLowerCase();
          return ar.includes(q) || en.includes(q);
        });
      }

      if (filtered.length === 0) {
        listElem.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">لا توجد مجلة مطابقة لبحثك</div>`;
      } else {
        listElem.innerHTML = filtered.map(j => {
          const isSelected = Boolean(currentVal && (currentVal === j.ar || currentVal === j.en));
          return `
            <button type="button" data-ar="${escapeHtml(j.ar)}"
              class="w-full text-right px-3.5 py-2.5 transition flex items-start justify-between gap-2 ${isSelected ? 'bg-emerald-50 border-r-4 border-emerald-500' : 'hover:bg-slate-50'}">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold text-slate-800 leading-snug whitespace-normal break-words">${escapeHtml(j.ar)}</div>
                ${j.en ? `<div class="text-[11px] text-slate-500 leading-tight whitespace-normal break-words mt-0.5" dir="ltr">${escapeHtml(j.en)}</div>` : ''}
              </div>
              ${isSelected ? '<i class="fa-solid fa-check text-emerald-600 text-xs mt-1 shrink-0"></i>' : ''}
            </button>
          `;
        }).join('');
      }

      if (countElem) {
        countElem.textContent = `${filtered.length} مجلة`;
      }
      updateIasjTriggerLabel(filtered.length);
    }

    function selectIasjOption(val) {
      if (!val || typeof IASJ_MASTER_JOURNALS === 'undefined') return;
      const vNorm = val.trim().toLowerCase();
      const matched = IASJ_MASTER_JOURNALS.find(j => {
        const ar = (j.ar || '').trim().toLowerCase();
        const en = (j.en || '').trim().toLowerCase();
        return ar === vNorm || en === vNorm || (ar && (ar.includes(vNorm) || vNorm.includes(ar)));
      });
      if (matched) {
        chooseIasjJournal(matched.ar, true);
      }
    }

    function proceedToForm() {
      const selectedRadio = document.querySelector('input[name="dept_selection"]:checked');
      if (!selectedRadio) {
        Swal.fire({
          icon: 'warning',
          title: 'يرجى اختيار القسم أولاً',
          text: 'حدد أحد الأقسام   للمتابعة',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      appState.selectedDepartment = selectedRadio.value;
      updateDeptView();

      const checkerViewEl = document.getElementById("view-research-checker");
      if (checkerViewEl) checkerViewEl.classList.add("hidden");
      document.getElementById("step-select-department").classList.add("hidden");
      document.getElementById("step-main-form").classList.remove("hidden");
      handleJournalCategoryChange();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function backToDeptSelection() {
      if (appState.researchList.length > 0) {
        Swal.fire({
          title: 'هل ترغب بتغيير القسم؟',
          text: 'لديك بحوث مضافة في الجدول، عند تغيير القسم ستحتفض ب البيانات  بعد تغييرك للقسم .',
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: 'نعم',
          cancelButtonText: 'إلغاء'
        }).then((result) => {
          if (result.isConfirmed) {
            document.getElementById("step-main-form").classList.add("hidden");
            document.getElementById("step-select-department").classList.remove("hidden");
          }
        });
      } else {
        document.getElementById("step-main-form").classList.add("hidden");
        document.getElementById("step-select-department").classList.remove("hidden");
      }
    }

    function goToHomeView() {
      try {
        if (typeof closeReportsModal === 'function') closeReportsModal();
        if (typeof closeArchiveModal === 'function') closeArchiveModal();
        if (typeof closeSettingsModal === 'function') closeSettingsModal();
        if (typeof closeAboutModal === 'function') closeAboutModal();
        if (typeof closeSuccessModal === 'function') closeSuccessModal();
      } catch (e) {}

      appState.isEditingReport = false;
      appState.editingReportId = null;
      appState.currentReportId = "";
      appState.researchList = [];
      editingResearchItemId = null;

      if (typeof hideEditingBanner === 'function') hideEditingBanner();
      if (typeof resetFormInputs === 'function') resetFormInputs();
      if (typeof renderTable === 'function') renderTable();

      const checkerView = document.getElementById("view-research-checker");
      const stepForm = document.getElementById("step-main-form");
      const stepDept = document.getElementById("step-select-department");
      const mainContainer = document.getElementById("main-container");

      if (checkerView) checkerView.classList.add("hidden");
      if (stepForm) stepForm.classList.add("hidden");
      if (stepDept) stepDept.classList.remove("hidden");
      if (mainContainer) mainContainer.classList.add("max-w-[96rem]");

      if (typeof clearUiState === 'function') clearUiState();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function updateDeptView() {
      const deptName = appState.selectedDepartment;
      const displaySelectedDept = document.getElementById("display-selected-dept");
      if (displaySelectedDept) displaySelectedDept.textContent = deptName;
      const headerDeptName = document.getElementById("header-dept-name");
      if (headerDeptName) headerDeptName.textContent = deptName;
      updateNextSequence();
    }

    function updateNextSequence() {
      const nextSeq = appState.researchList.length + 1;
      document.getElementById("input-seq").value = nextSeq;
    }

    
    let editingResearchItemId = null;

    function getCombinedReportsList() {
      let localArchive = [];
      try {
        const key = getCollegeArchiveKey();
        localArchive = key ? JSON.parse(localStorage.getItem(key) || '[]') : [];
      } catch (e) { localArchive = []; }

      const serverArchive = (appState.archiveData && Array.isArray(appState.archiveData)) ? appState.archiveData : [];
      const map = {};

      localArchive.forEach(r => {
        if (r && r.reportId) map[String(r.reportId).trim()] = r;
      });

      serverArchive.forEach(r => {
        if (r && r.reportId) {
          const id = String(r.reportId).trim();
          const existing = map[id];
          map[id] = Object.assign({}, existing || {}, r, {
            items: (r.items && r.items.length > 0) ? r.items : (existing && existing.items ? existing.items : [])
          });
        }
      });

      return Object.values(map).sort((a, b) => {
        return String(b.createdAt || b.reportId).localeCompare(String(a.createdAt || a.reportId));
      });
    }

    function openReportsModal() {
      const modal = document.getElementById("modal-reports");
      if (!modal) return;
      modal.classList.remove("hidden");

      const records = getCombinedReportsList();
      renderReportsModalTable(records);
      updateReportsCountBadge(records.length);

      if (appState.scriptUrl) {
        fetchReportsFromServerQuietly();
      }
    }

    function closeReportsModal() {
      const modal = document.getElementById("modal-reports");
      if (modal) modal.classList.add("hidden");
    }

    function updateReportsCountBadge(count) {
      const badge = document.getElementById("reports-count-badge");
      if (badge) badge.textContent = `${count} محضر`;
      updateNavReportsBadge();
    }

    function updateNavReportsBadge() {
      const navBadge = document.getElementById("nav-reports-badge");
      if (!navBadge) return;
      const count = getCombinedReportsList().length;
      if (count > 0) {
        navBadge.textContent = count;
        navBadge.classList.remove("hidden");
      } else {
        navBadge.classList.add("hidden");
      }
    }

    function renderReportsModalTable(records) {
      const tbody = document.getElementById("reports-table-body");
      if (!tbody) return;

      if (!records || records.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="7" class="text-center py-10 text-slate-400">
              <i class="fa-regular fa-folder-open text-3xl mb-2 block text-slate-300"></i>
              <p class="font-bold text-slate-600">لا توجد أي محاضر مصدرة حتى الآن</p>
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = records.map(rec => {
        const itemCount = (rec.items && Array.isArray(rec.items) && rec.items.length > 0)
          ? rec.items.length
          : (rec.researchCount || 0);

        return `
          <tr class="hover:bg-sky-50/50 transition border-b border-slate-100">
            <td class="py-3 px-3 font-mono font-bold text-sky-800">
              <span class="bg-sky-50 px-2 py-0.5 rounded border border-sky-200">${escapeHtml(rec.reportId)}</span>
            </td>
            <td class="py-3 px-3 text-slate-600 font-mono text-[11px]">${escapeHtml(rec.createdAt || '-')}</td>
            <td class="py-3 px-3 font-bold text-slate-800">${escapeHtml(rec.department)}</td>
            <td class="py-3 px-3 text-center">
              <span class="bg-slate-100 text-slate-800 px-2 py-0.5 rounded-full font-bold">${escapeHtml(itemCount)} بحث</span>
            </td>
            <td class="py-3 px-3 text-slate-700 truncate max-w-[180px]" title="${escapeHtml(rec.authors || '-')}">
              ${escapeHtml(rec.authors || '-')}
            </td>
            <td class="py-3 px-3 text-center">
              <span class="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-200 text-[11px]">
                <i class="fa-solid fa-circle-check text-[9px]"></i>
                ${escapeHtml(rec.status || 'تم التصدير')}
              </span>
            </td>
            <td class="py-3 px-3 text-center">
              <div class="flex items-center justify-center gap-1.5 flex-wrap">
                <button type="button" data-report-action="edit" data-report-id="${escapeHtml(rec.reportId)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm transition active:scale-95" title="تعديل  المحضر  ">
                  <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                  <span>تعديل</span>
                </button>

                <button type="button" data-report-action="reexport" data-report-id="${escapeHtml(rec.reportId)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition active:scale-95" title="إعادة تصدير المحضر   ">
                  <i class="fa-solid fa-file-pdf text-[10px]"></i>
                  <span>إعادة تصدير</span>
                </button>

                <button type="button" data-report-action="print" data-report-id="${escapeHtml(rec.reportId)}" class="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition" title="طباعة   ">
                  <i class="fa-solid fa-print"></i>
                </button>

                <button type="button" data-report-action="inspect" data-report-id="${escapeHtml(rec.reportId)}" class="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-bold border border-teal-200 transition" title="اضغط هنا لعرض  بيانات الفحص">
                  <i class="fa-solid fa-microscope"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      if (!tbody.dataset.delegated) {
        tbody.dataset.delegated = '1';
        tbody.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-report-action]');
          if (!btn) return;
          const id = btn.dataset.reportId || '';
          const act = btn.dataset.reportAction;
          if (act === 'edit') loadReportForEditing(id);
          else if (act === 'reexport') quickReExportReport(id);
          else if (act === 'print') openPdfPrintWindow(id);
          else if (act === 'inspect') openResearchCheckerFromReports(id);
        });
      }
    }

    function filterReportsModalList() {
      const query = (document.getElementById("reports-search-input")?.value || "").trim().toLowerCase();
      const deptFilter = document.getElementById("reports-dept-filter")?.value || "ALL";

      let records = getCombinedReportsList();

      if (deptFilter !== "ALL") {
        records = records.filter(r => r.department === deptFilter);
      }

      if (query) {
        records = records.filter(r =>
          (r.reportId && r.reportId.toLowerCase().includes(query)) ||
          (r.department && r.department.toLowerCase().includes(query)) ||
          (r.authors && r.authors.toLowerCase().includes(query))
        );
      }

      renderReportsModalTable(records);
      updateReportsCountBadge(records.length);
    }

    async function syncAndRefreshReportsModal() {
      const tbody = document.getElementById("reports-table-body");
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-sky-600"><i class="fa-solid fa-spinner fa-spin ml-2"></i> جاري تحديث  السجل...</td></tr>`;
      }
      if (appState.scriptUrl) {
        await fetchReportsFromServerQuietly();
      }
      filterReportsModalList();
    }

    async function fetchReportsFromServerQuietly() {
      if (!appState.scriptUrl || !appState.sessionToken || !appState.college) return;
      try {
        const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: "get_records",
            token: appState.sessionToken,
            collegeId: appState.college.id
          })
        });
        const data = await res.json();
        if (data && data.ok === false && data.unauthorized) {
          forceLogoutToLogin('انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.');
          return;
        }
        if (data && data.records) {
          let serverRecords = data.records;
          if (data.items && Array.isArray(data.items)) {
            serverRecords = serverRecords.map(rec => {
              const recItems = data.items.filter(it =>
                String(it.reportId).trim() === String(rec.reportId).trim()
              );
              return Object.assign({}, rec, { items: recItems });
            });
          }
          const key = getCollegeArchiveKey();
          const localArchive = key ? JSON.parse(localStorage.getItem(key) || '[]') : [];
          const merged = mergeArchiveRecords(serverRecords, localArchive);
          if (key) localStorage.setItem(key, JSON.stringify(merged));
          appState.archiveData = merged;
          filterReportsModalList();
        }
      } catch (e) {
        console.warn("Quiet server sync:", e);
      }
    }

    function loadReportForEditing(reportId) {
      const allRecords = getCombinedReportsList();
      const targetReport = allRecords.find(r => String(r.reportId).trim() === String(reportId).trim());

      if (!targetReport) {
        Swal.fire({
          icon: 'error',
          title: 'تعذر العثور على المحضر',
          text: 'لم يتم العثور على بيانات هذا المحضر في السجل.',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      const items = targetReport.items || [];
      if (items.length === 0) {
        Swal.fire({
          icon: 'warning',
          title: 'لا توجد بحوث محفوظة في هذا المحضر',
          text: 'المحضر لا يحتوي على بحوث محفوظة أو لم يتم حفظ تفاصيلها.',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      const performLoad = () => {
        showMiniLoader();
        try {
          appState.selectedDepartment = targetReport.department || (appState.college && appState.college.departments && appState.college.departments[0]) || '';

          const safeDeptSelector = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(appState.selectedDepartment) : appState.selectedDepartment.replace(/["\\]/g, '\\$&');
          const radio = document.querySelector(`input[name="dept_selection"][value="${safeDeptSelector}"]`);
          if (radio) radio.checked = true;

          appState.isEditingReport = true;
          appState.editingReportId = targetReport.reportId;
          appState.currentReportId = targetReport.reportId;

          appState.researchList = items.map((it, idx) => ({
            id: (Number.isFinite(Number(it.id)) && Number(it.id) > 0) ? Number(it.id) : (Date.now() + idx + 1),
            seq: idx + 1,
            title: it.title || '',
            journal: it.journal || '',
            publisher: getItemPublisher(it),
            issn: getItemPublisher(it).slice(0, 50),
            journalCategory: it.journalCategory || 'مجلة عالمية',
            citeScore: (it.citeScore !== undefined && it.citeScore !== null && it.citeScore !== '') ? String(it.citeScore) : '0',
            researchType: it.researchType || 'منفرد',
            authorName: it.authorName || '',
            authorOrder: it.authorOrder || 'الأول',
            publishDate: it.publishDate || '',
            link: it.link || '',
            scopusStatus: it.scopusStatus || '',
            scopusYears: it.scopusYears || '',
            isScopusCovered: isItemScopusCovered(it)
          }));

          updateDeptView();

          const checkerView = document.getElementById("view-research-checker");
          if (checkerView) checkerView.classList.add("hidden");
          document.getElementById("step-select-department").classList.add("hidden");
          document.getElementById("step-main-form").classList.remove("hidden");
          closeReportsModal();
          closeArchiveModal();

          showEditingBanner(targetReport.reportId, targetReport.department);

          renderTable();
          handleJournalCategoryChange();

          const loadedReportId = targetReport.reportId;
          (async () => {
            let changed = false;
            for (let i = 0; i < appState.researchList.length; i++) {
              if (!appState.isEditingReport || appState.editingReportId !== loadedReportId) break;
              const it = appState.researchList[i];
              if (it.journalCategory !== 'مجلة عالمية' && it.journalCategory !== 'مؤتمر عالمي') continue;
              if (!it.scopusStatus || !it.scopusYears || it.scopusYears === 'غير مشمول بالفحص') {
                try {
                  const sc = await fetchScopusCoverage(it.journal, it.journalCategory);
                  if (!appState.isEditingReport || appState.editingReportId !== loadedReportId) break;
                  it.scopusStatus = sc.status;
                  it.scopusYears = sc.years;
                  it.isScopusCovered = sc.isCovered;
                  changed = true;
                  renderTable();
                } catch (e) {}
              }
            }
            if (changed && appState.isEditingReport && appState.editingReportId === loadedReportId) {
              renderTable();
            }
          })();

          Swal.fire({
            icon: 'success',
            title: 'يتم تعديل المحضر...',
            html: `تم  <b>${appState.researchList.length}</b> بحوث خاصة بـ <b>${escapeHtml(appState.selectedDepartment)}</b>.<br>يمكنك تعديل  بحث أو إضافة/حذف ".`,
            timer: 2600,
            showConfirmButton: false
          });

          const tableHeader = document.getElementById("table-official-header-text");
          if (tableHeader) {
            tableHeader.scrollIntoView({ behavior: 'smooth' });
          }
        } finally {
          setTimeout(() => hideMiniLoader(), 180);
        }
      };

      if (appState.researchList.length > 0) {
        Swal.fire({
          title: 'هل تريد استبدال البحوث الحالية؟',
          text: `لديك حالياً ${appState.researchList.length} بحوث في الجدول. سيتم استبدالها ببيانات المحضر [${reportId}] للبدء بتعديله.`,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'نعم، فتح للتعديل',
          cancelButtonText: 'إلغاء',
          confirmButtonColor: '#f59e0b',
          cancelButtonColor: '#64748b'
        }).then(result => {
          if (result.isConfirmed) {
            performLoad();
          }
        });
      } else {
        performLoad();
      }
    }

    function showEditingBanner(reportId, dept) {
      const banner = document.getElementById("editing-report-banner");
      const bannerId = document.getElementById("banner-editing-report-id");
      const bannerDept = document.getElementById("banner-editing-dept");
      if (banner && bannerId && bannerDept) {
        bannerId.textContent = reportId;
        bannerDept.textContent = dept;
        banner.classList.remove("hidden");
      }

      const exportText = document.getElementById("btn-export-text");
      const exportIcon = document.getElementById("btn-export-icon");
      if (exportText) exportText.textContent = "تحديث وتصدير المحضر ";
      if (exportIcon) {
        exportIcon.className = "inline-flex items-center text-amber-300";
        exportIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;
      }
    }

    function hideEditingBanner() {
      const banner = document.getElementById("editing-report-banner");
      if (banner) banner.classList.add("hidden");

      const exportText = document.getElementById("btn-export-text");
      const exportIcon = document.getElementById("btn-export-icon");
      if (exportText) exportText.textContent = "تصدير المحضر ";
      if (exportIcon) {
        exportIcon.className = "inline-flex items-center text-white";
        exportIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>`;
      }
    }

    function cancelEditingReport() {
      Swal.fire({
        title: 'إلغاء وضع تعديل البيانات؟',
        text: 'هل ترغب بإلغاء تعديل المحضر ؟',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'نعم، بدء محضر جديد',
        cancelButtonText: 'البقاء في وضع تعديل البيانات',
        confirmButtonColor: '#e11d48',
        cancelButtonColor: '#64748b'
      }).then(result => {
        if (result.isConfirmed) {
          appState.isEditingReport = false;
          appState.editingReportId = null;
          appState.currentReportId = null;
          appState.researchList = [];
          hideEditingBanner();
          renderTable();
          resetFormInputs();
          cancelItemEdit();
          updateNextSequence();
          Swal.fire({
            toast: true,
            position: 'top-start',
            icon: 'info',
            title: 'تم إفراغ الجدول وبدء محضر جديد',
            showConfirmButton: false,
            timer: 1500
          });
        }
      });
    }

    function startEditResearchItem(id) {
      const item = appState.researchList.find(it => it.id === id);
      if (!item) return;

      editingResearchItemId = id;

      document.getElementById("input-seq").value = item.seq;
      document.getElementById("input-title").value = item.title || "";
      document.getElementById("input-journal-category").value = item.journalCategory || "مجلة عالمية";
      handleJournalCategoryChange();

      if (item.journalCategory === "مجلة محلية") {
        selectIasjOption(item.journal);
      } else {
        const textInput = document.getElementById("input-journal");
        if (textInput) textInput.value = item.journal || "";
      }

      const pubInput = document.getElementById("input-publisher");
      if (pubInput) {
        pubInput.value = getItemPublisher(item);
        updatePredatoryInputAlert(pubInput.value.trim(), "publisher-predatory-alert", "publisher-predatory-alert-text", "دار النشر");
      }

      document.getElementById("input-citescore").value = item.citeScore || "0";
      document.getElementById("input-research-type").value = item.researchType || "منفرد";
      document.getElementById("input-author").value = item.authorName || "";
      document.getElementById("input-author-order").value = item.authorOrder || "الأول";
      document.getElementById("input-publish-date").value = item.publishDate || "";
      document.getElementById("input-link").value = item.link || "";

      const submitText = document.getElementById("btn-add-item-text");
      const submitIcon = document.getElementById("btn-add-item-icon");
      if (submitText) submitText.textContent = "حفظ تعديلات البحث";
      if (submitIcon) submitIcon.className = "fa-solid fa-floppy-disk text-amber-300";

      const cancelEditBtn = document.getElementById("btn-cancel-item-edit");
      if (cancelEditBtn) cancelEditBtn.classList.remove("hidden");

      document.getElementById("research-form").scrollIntoView({ behavior: 'smooth' });
      syncCiteScoreFromApi();
    }

    function cancelItemEdit() {
      editingResearchItemId = null;
      resetFormInputs();

      const submitText = document.getElementById("btn-add-item-text");
      const submitIcon = document.getElementById("btn-add-item-icon");
      if (submitText) submitText.textContent = "اضافة";
      if (submitIcon) submitIcon.className = "fa-solid fa-plus text-amber-400";

      const cancelEditBtn = document.getElementById("btn-cancel-item-edit");
      if (cancelEditBtn) cancelEditBtn.classList.add("hidden");

      updateNextSequence();
    }

    function quickReExportReport(reportId) {
      loadReportForEditing(reportId);
      setTimeout(() => {
        handleExportPdfOnly();
      }, 350);
    }

    function openResearchCheckerFromReports(reportId) {
      closeReportsModal();
      openResearchCheckerModal(reportId);
    }


    
    const scopusCache = {};

    function findBestScopusEntry(entries, targetTitle) {
      if (!entries || entries.length === 0) return null;
      const cleanTarget = targetTitle.trim().toLowerCase();
      const targetNoPunct = cleanTarget.replace(/[^a-z0-9]/g, '');

      for (const e of entries) {
        const t = (e['dc:title'] || '').trim().toLowerCase();
        if (t === cleanTarget) return e;
      }

      for (const e of entries) {
        const t = (e['dc:title'] || '').trim().toLowerCase();
        const noParens = t.replace(/\s*\([^)]*\)/g, '').trim();
        if (noParens === cleanTarget) return e;
      }

      for (const e of entries) {
        const t = (e['dc:title'] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (t === targetNoPunct) return e;
      }

      for (const e of entries) {
        const t = (e['dc:title'] || '').toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
        if (t === targetNoPunct) return e;
      }

      if (entries.length === 1) {
        return entries[0];
      }

      for (const e of entries) {
        const t = (e['dc:title'] || '').trim().toLowerCase();
        if (t.startsWith(cleanTarget + ' ') || t.startsWith(cleanTarget + ':')) return e;
      }

      return entries[0] || null;
    }

    function isItemScopusCovered(item) {
      if (!item) return false;
      if (item.isScopusCovered === true || item.isScopusCovered === 1 || item.isScopusCovered === 'true') return true;
      const status = String(item.scopusStatus || '').trim();
      return status.includes('ضمن تصنيف سكوباس') || status.includes('مفهرسة في سكوباس');
    }

    let runtimeScopusKeys = [];
    let runtimeScopusKeyIndex = 0;
    const scopusInFlightQueries = new Map();

    function setRuntimeScopusKeys(keysInput) {
      let list = [];
      if (Array.isArray(keysInput)) {
        list = keysInput.map(k => String(k || '').trim()).filter(Boolean);
      } else if (typeof keysInput === 'string' && keysInput.trim()) {
        list = keysInput.split(',').map(k => k.trim()).filter(Boolean);
      }
      const unique = Array.from(new Set(list));
      if (unique.length > 0) {
        runtimeScopusKeys = unique;
        runtimeScopusKeyIndex = 0;
      }
    }

    async function queryElsevierDirect(q, apiKey) {
      try {
        const url = `https://api.elsevier.com/content/serial/title?title=${encodeURIComponent(q)}&apiKey=${encodeURIComponent(apiKey)}&httpAccept=application/json&view=CITESCORE`;
        const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
        if (!res.ok) return { ok: false, status: res.status, entries: [] };
        const data = await res.json();
        return { ok: true, status: 200, entries: data?.['serial-metadata-response']?.entry || [] };
      } catch (e) {
        return { ok: false, status: 0, entries: [] };
      }
    }

    async function queryElsevierWithPool(q) {
      const total = runtimeScopusKeys.length;
      if (total === 0) return [];
      const startIdx = runtimeScopusKeyIndex % total;
      runtimeScopusKeyIndex = (runtimeScopusKeyIndex + 1) % total;

      let sawRateLimit = false;
      for (let attempt = 0; attempt < total; attempt++) {
        const apiKey = runtimeScopusKeys[(startIdx + attempt) % total];
        const result = await queryElsevierDirect(q, apiKey);
        if (result.ok) {
          return result.entries;
        }
        if (result.status === 429) {
          sawRateLimit = true;
          continue;
        }
        if (result.status === 401 || result.status === 403 || result.status >= 500 || result.status === 0) {
          continue;
        }
        return [];
      }

      if (sawRateLimit) {
        await new Promise(resolve => setTimeout(resolve, 350));
        const retryKey = runtimeScopusKeys[runtimeScopusKeyIndex % total];
        runtimeScopusKeyIndex = (runtimeScopusKeyIndex + 1) % total;
        const retryResult = await queryElsevierDirect(q, retryKey);
        if (retryResult.ok) return retryResult.entries;
      }
      return [];
    }

    async function queryElsevierApi(q) {
      const normKey = String(q || '').trim().toLowerCase();
      if (!normKey) return [];
      if (scopusInFlightQueries.has(normKey)) {
        return await scopusInFlightQueries.get(normKey);
      }

      const task = (async () => {
        try {
          if (runtimeScopusKeys.length > 0) {
            return await queryElsevierWithPool(q);
          }
          if (!appState.scriptUrl || !appState.sessionToken || !appState.college) return [];
          const res = await fetch(appState.scriptUrl, {
            credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'scopus_lookup',
              token: appState.sessionToken,
              collegeId: appState.college.id,
              query: q
            })
          });
          if (!res.ok) return [];
          const data = await res.json();
          if (data && data.ok && Array.isArray(data.entries)) {
            return data.entries;
          }
          if (data && Array.isArray(data.fallbackKeys) && data.fallbackKeys.length > 0) {
            setRuntimeScopusKeys(data.fallbackKeys);
            return await queryElsevierWithPool(q);
          }
          if (data && data.fallbackKey) {
            setRuntimeScopusKeys(data.fallbackKey);
            return await queryElsevierWithPool(q);
          }
          return [];
        } catch (e) {
          return [];
        }
      })();

      scopusInFlightQueries.set(normKey, task);
      try {
        return await task;
      } finally {
        scopusInFlightQueries.delete(normKey);
      }
    }

    async function fetchScopusCoverage(journalTitle, journalCategory) {
      if (journalCategory && journalCategory !== "مجلة عالمية" && journalCategory !== "مؤتمر عالمي") {
        return {
          status: journalCategory,
          years: "غير مشمول بالفحص",
          isCovered: false,
          notApplicable: true
        };
      }

      if (!journalTitle || !journalTitle.trim()) {
        return { status: "خارج تصنيف سكوباس", years: "غير محدد", isCovered: false, notApplicable: false };
      }

      const cleanTitle = journalTitle.trim();
      const cacheKey = cleanTitle.toLowerCase();
      if (scopusCache[cacheKey]) return scopusCache[cacheKey];

      try {
        let entries = await queryElsevierApi(cleanTitle);

        if (entries.length === 0 && cleanTitle.includes('&')) {
          entries = await queryElsevierApi(cleanTitle.replace(/&/g, 'and'));
        } else if (entries.length === 0 && cleanTitle.toLowerCase().includes(' and ')) {
          entries = await queryElsevierApi(cleanTitle.replace(/\band\b/gi, '&'));
        }

        if (entries.length === 0) {
          const words = cleanTitle.split(/\s+/);
          if (words.length >= 2) {
            const prefixQuery = words.slice(0, words.length - 1).join(' ');
            if (prefixQuery.length >= 4) {
              const fallbackEntries = await queryElsevierApi(prefixQuery);
              if (fallbackEntries.length > 0) {
                const lastWord = words[words.length - 1].toLowerCase();
                for (const fe of fallbackEntries) {
                  const ft = (fe['dc:title'] || '').toLowerCase();
                  if (ft.includes(words[0].toLowerCase()) && ft.includes(lastWord.slice(0, Math.max(3, lastWord.length - 2)))) {
                    entries = [fe];
                    break;
                  }
                }
                if (entries.length === 0 && fallbackEntries.length === 1) {
                  entries = fallbackEntries;
                }
              }
            }
          }
        }

        if (entries.length === 0) {
          const fallback = { status: "خارج تصنيف سكوباس", years: "غير مفهرسة", isCovered: false, notApplicable: false };
          scopusCache[cacheKey] = fallback;
          return fallback;
        }

        const matched = findBestScopusEntry(entries, cleanTitle);
        if (!matched) {
          const fallback = { status: "خارج تصنيف سكوباس", years: "غير مفهرسة", isCovered: false, notApplicable: false };
          scopusCache[cacheKey] = fallback;
          return fallback;
        }

        const startYear = matched.coverageStartYear || '';
        const endYear = matched.coverageEndYear || '';
        const currentYear = new Date().getFullYear();
        const endYearNum = parseInt(endYear, 10);

        const csList = matched.citeScoreYearInfoList || {};
        const tracker = csList.citeScoreTracker;
        const yearsInfo = csList.citeScoreYearInfo || [];
        const hasInProgress = Array.isArray(yearsInfo) && yearsInfo.some(y => y['@status'] === 'In-Progress');

        const hasActiveTracker = tracker !== null && tracker !== undefined && tracker !== '' && !isNaN(parseFloat(String(tracker)));

        // Extract official CiteScore metric (prefer published citeScoreCurrentMetric, fallback to tracker)
        const metricRaw = csList.citeScoreCurrentMetric;
        let officialCiteScore = null;
        if (metricRaw !== null && metricRaw !== undefined && String(metricRaw).trim() !== '' && !isNaN(parseFloat(String(metricRaw)))) {
          officialCiteScore = String(metricRaw).trim();
        } else if (hasActiveTracker) {
          officialCiteScore = String(tracker).trim();
        }

        let isDiscontinued = false;
        if (hasActiveTracker || hasInProgress) {
          isDiscontinued = false;
        } else if (!isNaN(endYearNum) && endYearNum < (currentYear - 2)) {
          isDiscontinued = true;
        } else if (!isNaN(endYearNum)) {
          isDiscontinued = true;
        } else {
          isDiscontinued = false;
        }

        const isCovered = !isDiscontinued && (hasActiveTracker || hasInProgress || !isNaN(endYearNum) || (startYear && !endYear));

        let statusText = "";
        let yearsText = "";

        if (isDiscontinued) {
          statusText = "خارج تصنيف سكوباس";
          if (startYear && endYear) {
            yearsText = "تغطية متوقفة (" + startYear + " - " + endYear + ")";
          } else {
            yearsText = "تغطية متوقفة (Discontinued)";
          }
        } else if (isCovered) {
          statusText = "ضمن تصنيف سكوباس";
          if (hasActiveTracker && (!endYear || endYearNum < (currentYear - 2))) {
            yearsText = "تغطية  مستمرة";
          } else if (startYear && endYear) {
            yearsText = "من " + startYear + " إلى " + endYear;
          } else if (startYear) {
            yearsText = "من " + startYear + " حتى الآن";
          } else {
            yearsText = "تغطية  مستمرة";
          }
        } else {
          statusText = "خارج تصنيف سكوباس";
          yearsText = "غير مفهرسة";
        }

        const result = {
          status: statusText,
          years: yearsText,
          isCovered: isCovered,
          isDiscontinued: isDiscontinued,
          notApplicable: false,
          sourceTitle: matched['dc:title'],
          sourceId: matched['source-id'],
          citeScore: officialCiteScore
        };

        scopusCache[cacheKey] = result;
        return result;

      } catch (err) {
        console.warn("Scopus API call note:", err);
        return { status: "خارج تصنيف سكوباس", years: "غير مفهرسة", isCovered: false, notApplicable: false, citeScore: null };
      }
    }

    // Compare user-entered CiteScore against Scopus API value; keep if equal, fill/correct otherwise
    function resolveCiteScoreWithApi(userValue, apiCiteScore) {
      const rawUser = (userValue !== null && userValue !== undefined) ? String(userValue).trim() : '';
      if (apiCiteScore === null || apiCiteScore === undefined || String(apiCiteScore).trim() === '') {
        return { value: rawUser, changed: false, status: 'unavailable' };
      }
      const apiStr = String(apiCiteScore).trim();
      const apiNum = parseFloat(apiStr);
      if (isNaN(apiNum)) {
        return { value: rawUser, changed: false, status: 'unavailable' };
      }

      const isNumericInput = /^-?\d+(\.\d+)?$/.test(rawUser);
      if (isNumericInput) {
        const userNum = parseFloat(rawUser);
        if (Math.abs(userNum - apiNum) < 0.001) {
          return { value: rawUser, changed: false, status: 'matched' };
        }
        return { value: apiStr, changed: true, status: 'corrected' };
      }

      return { value: apiStr, changed: true, status: 'filled' };
    }

    function setCiteScoreStatusUI(html) {
      const el = document.getElementById("citescore-api-status");
      if (el) el.innerHTML = html || '';
    }

    let citeScoreLookupSeq = 0;
    let citeScoreLookupTimer = null;

    function clearCiteScoreLookupUI() {
      if (citeScoreLookupTimer) {
        clearTimeout(citeScoreLookupTimer);
        citeScoreLookupTimer = null;
      }
      citeScoreLookupSeq++;
      setCiteScoreStatusUI('');
    }

    async function syncCiteScoreFromApi() {
      const catSelect = document.getElementById("input-journal-category");
      const textInput = document.getElementById("input-journal");
      const citeInput = document.getElementById("input-citescore");
      if (!catSelect || !textInput || !citeInput) return null;

      const category = catSelect.value;
      const journal = textInput.value.trim();

      if (category !== "مجلة عالمية" && category !== "مؤتمر عالمي") {
        clearCiteScoreLookupUI();
        return null;
      }
      if (journal.length < 3) {
        clearCiteScoreLookupUI();
        return null;
      }

      const reqSeq = ++citeScoreLookupSeq;
      setCiteScoreStatusUI('<span class="text-sky-600"><i class="fa-solid fa-spinner fa-spin ml-1"></i>Checking CiteScore in Scopus...</span>');

      try {
        const scopusData = await fetchScopusCoverage(journal, category);
        if (reqSeq !== citeScoreLookupSeq) return null;
        if (catSelect.value !== category || textInput.value.trim() !== journal) return null;

        if (scopusData && scopusData.citeScore !== null && scopusData.citeScore !== undefined) {
          const res = resolveCiteScoreWithApi(citeInput.value, scopusData.citeScore);
          if (res.status === 'matched') {
            setCiteScoreStatusUI(`<span class="text-emerald-700"><i class="fa-solid fa-circle-check ml-1"></i>مطابق (${escapeHtml(scopusData.citeScore)})</span>`);
          } else if (res.status === 'filled') {
            citeInput.value = res.value;
            setCiteScoreStatusUI(`<span class="text-emerald-700"><i class="fa-solid fa-circle-check ml-1"></i>Validation CiteScore : ${escapeHtml(res.value)}</span>`);
          } else if (res.status === 'corrected') {
            citeInput.value = res.value;
            citeInput.classList.add("ring-2", "ring-amber-400", "border-amber-400");
            setTimeout(() => citeInput.classList.remove("ring-2", "ring-amber-400", "border-amber-400"), 1800);
            setCiteScoreStatusUI(`<span class="text-amber-700"><i class="fa-solid fa-wand-magic-sparkles ml-1"></i>صُحّح تلقائياً إلى ${escapeHtml(res.value)}</span>`);
          }
          return scopusData;
        }

        setCiteScoreStatusUI('<span class="text-slate-400">CiteScore is not available on Scopus </span>');
        return scopusData;
      } catch (e) {
        if (reqSeq === citeScoreLookupSeq) setCiteScoreStatusUI('');
        return null;
      }
    }

    function updatePredatoryInputAlert(val, alertId, textId, labelPrefix) {
      const predAlert = document.getElementById(alertId);
      const predText = document.getElementById(textId);
      if (!predAlert || !predText) return;
      const pred = (val && typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(val) : null;
      if (pred && pred.isPredatory) {
        predAlert.classList.remove("hidden");
        predText.textContent = `${labelPrefix} مطابقة لـ "${pred.name}" المدرجة في (${pred.sourceName})`;
      } else {
        predAlert.classList.add("hidden");
        predText.textContent = "";
      }
    }

    function getItemPublisher(item) {
      if (!item) return '';
      return String(item.publisher || item.issn || '').trim();
    }

    function getPublisherApprovalResult(item) {
      const pub = getItemPublisher(item);
      const pred = (pub && typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(pub) : null;
      const isRejected = Boolean(pred && pred.isPredatory);
      return {
        publisher: pub,
        isApproved: !isRejected,
        label: isRejected ? 'دار نشر غير معتمد' : 'دار نشر معتمد',
        predatory: pred
      };
    }

    function handleJournalCategoryChange() {
      const catSelect = document.getElementById("input-journal-category");
      const citeInput = document.getElementById("input-citescore");
      const textInput = document.getElementById("input-journal");
      const selectWrapper = document.getElementById("wrapper-journal-select");
      const selectElem = document.getElementById("input-journal-select");
      const predAlert = document.getElementById("journal-predatory-alert");
      const modeIndicator = document.getElementById("journal-mode-indicator");

      if (!catSelect) return;
      const val = catSelect.value;

      const zeroCategories = ["مجلة محلية", "مجلة عربية", "مؤتمر محلي"];
      if (citeInput) {
        if (zeroCategories.includes(val)) {
          citeInput.value = "0";
          clearCiteScoreLookupUI();
        } else {
          if (citeInput.value === "0") {
            citeInput.value = "";
          }
          clearCiteScoreLookupUI();
        }
      }

      if (val === "مجلة محلية") {
        if (textInput) {
          textInput.setAttribute("list", "iasj-journals-datalist");
          textInput.classList.add("hidden");
          textInput.removeAttribute("required");
        }
        if (selectWrapper) {
          selectWrapper.classList.remove("hidden");
        }
        if (selectElem) {
          selectElem.removeAttribute("required");
          if (textInput && textInput.value) {
            selectIasjOption(textInput.value);
          }
        }
        if (modeIndicator) {
          modeIndicator.innerHTML = '<span class="text-emerald-700 font-bold"><i class="fa-solid fa-lock text-[9px] ml-0.5"></i></span>';
        }
        if (predAlert) predAlert.classList.add("hidden");
      } else {
        toggleIasjDropdown(false);
        if (textInput) {
          textInput.removeAttribute("list");
          textInput.classList.remove("hidden");
          textInput.setAttribute("required", "required");
          if (selectElem && selectElem.value && !textInput.value) {
            textInput.value = selectElem.value;
          }
        }
        if (selectWrapper) {
          selectWrapper.classList.add("hidden");
        }
        if (selectElem) {
          selectElem.removeAttribute("required");
        }
        if (modeIndicator) {
          modeIndicator.innerHTML = '<span class="text-slate-400"></span>';
        }
        if (textInput && textInput.value) {
          updatePredatoryInputAlert(textInput.value.trim(), "journal-predatory-alert", "journal-predatory-alert-text", "المجلة");
          syncCiteScoreFromApi();
        }
      }
      const pubInputEl = document.getElementById("input-publisher");
      if (pubInputEl) {
        updatePredatoryInputAlert(pubInputEl.value.trim(), "publisher-predatory-alert", "publisher-predatory-alert-text", "دار النشر");
      }
    }

    async function addResearchItem() {
      const form = document.getElementById("research-form");
      const journalCategory = document.getElementById("input-journal-category").value;

      let journal = "";
      if (journalCategory === "مجلة محلية") {
        const selectElem = document.getElementById("input-journal-select");
        journal = selectElem ? selectElem.value.trim() : "";
        if (!journal) {
          Swal.fire({
            icon: 'warning',
            title: 'يرجى اختيار المجلة من قائمة المجلات المحلية',
            text: 'للبحوث المنشورة في مجلة محلية، يجب اختيار اسم المجلة حصراً من قائمة المجلات العراقية المعتمدة .',
            confirmButtonText: 'حسناً',
            confirmButtonColor: '#0f172a'
          });
          const triggerBtn = document.getElementById("iasj-dropdown-trigger");
          if (triggerBtn) triggerBtn.focus();
          toggleIasjDropdown(true);
          return;
        }
      } else {
        const textInput = document.getElementById("input-journal");
        journal = textInput ? textInput.value.trim() : "";
        if (!journal) {
          textInput.reportValidity();
          return;
        }
      }

      const publisherInput = document.getElementById("input-publisher");
      const publisher = publisherInput ? publisherInput.value.trim() : "";

      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      if (typeof checkPredatoryStatus === 'function') {
        const predCheck = (journalCategory !== "مجلة محلية") ? checkPredatoryStatus(journal) : null;
        const pubPredCheck = publisher ? checkPredatoryStatus(publisher) : null;
        const flagged = [];
        if (predCheck && predCheck.isPredatory) flagged.push(predCheck);
        if (pubPredCheck && pubPredCheck.isPredatory) flagged.push(pubPredCheck);

        if (flagged.length > 0) {
          const flaggedHtml = flagged.map(f =>
            `تم العثور على <strong>${escapeHtml(f.name)}</strong> ضمن:<br><span style="color:#be123c;font-weight:bold;">${escapeHtml(f.sourceName)}</span>`
          ).join('<br><br>');
          const warnRes = await Swal.fire({
            icon: 'warning',
            title: ' تحذير: مجلة أو دار نشر مرفوضة!',
            html: `<div style="direction:rtl;text-align:right;font-size:13px;line-height:1.7;">
              ${flaggedHtml}<br><br>
              هل ترغب في المتابعة وإضافة هذا البحث إلى الجدول ؟
            </div>`,
            showCancelButton: true,
            confirmButtonText: 'نعم، إضافة  ',
            cancelButtonText: 'إلغاء ومراجعة البيانات',
            confirmButtonColor: '#dc2626',
            cancelButtonColor: '#0f172a'
          });
          if (!warnRes.isConfirmed) return;
        }
      }

      const seq = appState.researchList.length + 1;
      const title = document.getElementById("input-title").value.trim();
      const zeroCategories = ["مجلة محلية", "مجلة عربية", "مؤتمر محلي"];
      let citeScore = document.getElementById("input-citescore").value.trim();
      if (zeroCategories.includes(journalCategory)) {
        if (!citeScore || citeScore === '-') {
          citeScore = "0";
        }
      } else {
        if (!citeScore) citeScore = "-";
      }
      const researchType = document.getElementById("input-research-type").value;
      const authorName = document.getElementById("input-author").value.trim();
      const authorOrder = document.getElementById("input-author-order").value;
      const publishDate = document.getElementById("input-publish-date").value;
      const link = document.getElementById("input-link").value.trim();

      let scopusData = { status: journalCategory, years: 'غير مشمول بالفحص', isCovered: false, notApplicable: true, citeScore: null };
      let citeScoreAdjustedNote = '';
      if (journalCategory === "مجلة عالمية" || journalCategory === "مؤتمر عالمي") {
        try {
          scopusData = await fetchScopusCoverage(journal, journalCategory);
          if (scopusData && scopusData.citeScore !== null && scopusData.citeScore !== undefined) {
            const csRes = resolveCiteScoreWithApi(citeScore, scopusData.citeScore);
            if (csRes.changed) {
              citeScore = csRes.value;
              const citeInputEl = document.getElementById("input-citescore");
              if (citeInputEl) citeInputEl.value = citeScore;
              if (csRes.status === 'corrected') {
                citeScoreAdjustedNote = ` (صُحّح CiteScore تلقائياً إلى ${citeScore})`;
              }
            }
          }
        } catch (scopusErr) {
          console.warn("Scopus check:", scopusErr);
          scopusData = { status: 'خارج تصنيف سكوباس', years: 'غير مفهرسة', isCovered: false, notApplicable: false, citeScore: null };
        }
      }

      const newItem = {
        id: Date.now(),
        seq: seq,
        title: title,
        journal: journal,
        publisher: publisher,
        issn: publisher.slice(0, 50),
        journalCategory: journalCategory,
        citeScore: citeScore,
        researchType: researchType,
        authorName: authorName,
        authorOrder: authorOrder,
        publishDate: publishDate,
        link: link,
        scopusStatus: scopusData.status,
        scopusYears: scopusData.years,
        isScopusCovered: scopusData.isCovered
      };

      if (editingResearchItemId) {
        const editIdx = appState.researchList.findIndex(it => it.id === editingResearchItemId);
        if (editIdx !== -1) {
          appState.researchList[editIdx] = Object.assign({}, newItem, {
            id: editingResearchItemId,
            seq: appState.researchList[editIdx].seq
          });
          editingResearchItemId = null;
          cancelItemEdit();
          renderTable();
          const Toast = Swal.mixin({
            toast: true,
            position: 'top-start',
            showConfirmButton: false,
            timer: citeScoreAdjustedNote ? 3000 : 2000,
            timerProgressBar: true
          });
          Toast.fire({
            icon: 'success',
            title: 'تم تحديث البيانات بنجاح' + citeScoreAdjustedNote
          });
          return;
        }
      }
      appState.researchList.push(newItem);
      renderTable();
      resetFormInputs();

      const Toast = Swal.mixin({
        toast: true,
        position: 'top-start',
        showConfirmButton: false,
        timer: citeScoreAdjustedNote ? 3000 : 2000,
        timerProgressBar: true
      });
      Toast.fire({
        icon: 'success',
        title: `تمت إضافة البحث (ت: ${seq}) بنجاح` + citeScoreAdjustedNote
      });
    }

    function resetFormInputs() {
      document.getElementById("input-title").value = "";
      document.getElementById("input-journal").value = "";
      const pubInputReset = document.getElementById("input-publisher");
      if (pubInputReset) pubInputReset.value = "";
      const pubPredAlert = document.getElementById("publisher-predatory-alert");
      if (pubPredAlert) pubPredAlert.classList.add("hidden");
      const selectElem = document.getElementById("input-journal-select");
      if (selectElem) selectElem.value = "";
      const filterInput = document.getElementById("iasj-search-filter");
      if (filterInput) filterInput.value = "";
      toggleIasjDropdown(false);
      populateIasjSelect();

      const catSelect = document.getElementById("input-journal-category");
      const citeInput = document.getElementById("input-citescore");
      if (citeInput) {
        const zeroCategories = ["مجلة محلية", "مجلة عربية", "مؤتمر محلي"];
        if (catSelect && zeroCategories.includes(catSelect.value)) {
          citeInput.value = "0";
        } else {
          citeInput.value = "";
        }
      }
      clearCiteScoreLookupUI();
      document.getElementById("input-link").value = "";
      const predAlert = document.getElementById("journal-predatory-alert");
      if (predAlert) predAlert.classList.add("hidden");
      updateNextSequence();
    }

    function deleteResearchItem(id) {
      appState.researchList = appState.researchList.filter(item => item.id !== id);
      appState.researchList.forEach((item, index) => {
        item.seq = index + 1;
      });
      renderTable();
      updateNextSequence();
    }

    function renderTable() {
      const tbody = document.getElementById("research-table-body");
      const badge = document.getElementById("badge-count");
      badge.textContent = `${appState.researchList.length} بحث`;

      if (appState.researchList.length === 0) {
        tbody.innerHTML = `
          <tr id="empty-row" class="text-center text-slate-400 py-8">
            <td colspan="13" class="py-10">
              <div class="flex flex-col items-center justify-center">
                <i class="fa-regular fa-folder-open text-3xl mb-2 text-slate-300"></i>
                <p class="text-slate-500 font-medium">لم يتم إضافة أي بحث حتى الآن</p>
                <p class="text-xs text-slate-400">استخدم الاستمارة أعلاه لإدراج  بحوث التدريسيين</p>
              </div>
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = appState.researchList.map(item => {
        const pred = (typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(item.journal) : null;
        const predBadge = (pred && pred.isPredatory)
          ? `<div class="mt-1"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 max-w-full break-words" title="${escapeHtml(pred.sourceName)}"><i class="fa-solid fa-triangle-exclamation text-rose-600 shrink-0"></i><span>${escapeHtml(pred.sourceName)}</span></span></div>`
          : '';
        const pubRes = getPublisherApprovalResult(item);
        const pubPredBadge = (!pubRes.isApproved && pubRes.predatory)
          ? `<div class="mt-1"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 max-w-full break-words" title="${escapeHtml(pubRes.predatory.sourceName)}"><i class="fa-solid fa-triangle-exclamation text-rose-600 shrink-0"></i><span>${escapeHtml(pubRes.label)}</span></span></div>`
          : '';
        return `
        <tr class="hover:bg-slate-50 transition-colors">
          <td class="py-2 px-1 text-center font-bold text-slate-700 bg-slate-50/50">${escapeHtml(item.seq)}</td>
          <td class="py-2 px-2 font-semibold text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">${escapeHtml(item.title)}</td>
          <td class="py-2 px-2 text-slate-700 break-words [overflow-wrap:anywhere]">
            ${escapeHtml(item.journal)}
            ${predBadge}
          </td>
          <td class="py-2 px-2 text-slate-700 break-words [overflow-wrap:anywhere]">
            ${escapeHtml(pubRes.publisher || '-')}
            ${pubPredBadge}
          </td>
          <td class="py-2 px-1 text-center">
            <span class="inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold ${getCategoryBadgeStyle(item.journalCategory)}">
              ${escapeHtml(item.journalCategory)}
            </span>
          </td>
          <td class="py-2 px-1 text-center font-mono font-bold text-slate-700">${escapeHtml(item.citeScore)}</td>
          <td class="py-2 px-1 text-center">
            <span class="inline-block px-1.5 py-0.5 rounded-full text-[11px] font-bold ${item.researchType === 'مشترك' ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-50 text-amber-700'}">
              ${escapeHtml(item.researchType)}
            </span>
          </td>
          <td class="py-2 px-1.5 font-bold text-primary-900 break-words [overflow-wrap:anywhere]">${escapeHtml(item.authorName)}</td>
          <td class="py-2 px-1 text-center text-slate-600">${escapeHtml(item.authorOrder)}</td>
          <td class="py-2 px-1 text-center text-slate-600 font-mono text-[11px]">${escapeHtml(formatPublishDate(item.publishDate))}</td>
          <td class="py-2 px-1 text-center">
            ${(item.journalCategory && item.journalCategory !== 'مجلة عالمية' && item.journalCategory !== 'مؤتمر عالمي') ? `
              <div class="inline-flex flex-col items-center justify-center max-w-full">
                <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                  <i class="fa-solid fa-circle-minus text-slate-400 text-[9px] shrink-0"></i>
                  <span>${escapeHtml(item.journalCategory)}</span>
                </span>
                <span class="text-[9.5px] text-slate-400 font-semibold mt-0.5">
                  غير مشمول بالفحص
                </span>
              </div>
            ` : `
              <div class="inline-flex flex-col items-center justify-center max-w-full">
                <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isItemScopusCovered(item) ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'}">
                  <i class="fa-solid ${isItemScopusCovered(item) ? 'fa-circle-check text-emerald-600' : 'fa-circle-xmark text-rose-600'} text-[9px] shrink-0"></i>
                  <span>${escapeHtml(item.scopusStatus || (isItemScopusCovered(item) ? 'ضمن تصنيف سكوباس' : 'خارج تصنيف سكوباس'))}</span>
                </span>
                <span class="text-[10px] font-semibold text-slate-500 mt-0.5 font-mono">
                  ${escapeHtml(item.scopusYears || 'غير مفهرسة')}
                </span>
              </div>
            `}
          </td>
          <td class="py-2 px-1 text-center">
            <a href="${escapeHtml(sanitizeUrl(item.link))}" target="_blank" rel="noopener noreferrer" title="زيارة رابط البحث" class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-600 hover:text-white transition">
              <i class="fa-solid fa-arrow-up-right-from-square text-[11px]"></i>
            </a>
          </td>
          <td class="py-2 px-1 text-center">
            <div class="flex items-center justify-center gap-0.5">
              <button type="button" data-item-action="edit" data-item-id="${Number(item.id) || 0}" title="تعديل بيانات هذا البحث" class="text-amber-500 hover:text-amber-700 p-1 rounded hover:bg-amber-50 transition">
                <i class="fa-regular fa-pen-to-square text-xs"></i>
              </button>
              <button type="button" data-item-action="delete" data-item-id="${Number(item.id) || 0}" title="حذف البحث" class="text-rose-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition">
                <i class="fa-regular fa-trash-can text-xs"></i>
              </button>
            </div>
          </td>
        </tr>`;
      }).join('');

      if (!tbody.dataset.itemDelegated) {
        tbody.dataset.itemDelegated = '1';
        tbody.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-item-action]');
          if (!btn) return;
          const itemId = Number(btn.dataset.itemId);
          if (!Number.isFinite(itemId)) return;
          if (btn.dataset.itemAction === 'edit') startEditResearchItem(itemId);
          else if (btn.dataset.itemAction === 'delete') deleteResearchItem(itemId);
        });
      }
    }

    function getCategoryBadgeStyle(cat) {
      switch (cat) {
        case 'مجلة عالمية': return 'bg-emerald-100 text-emerald-800';
        case 'مجلة عربية': return 'bg-primary-100 text-primary-800';
        case 'مجلة محلية': return 'bg-primary-50 text-primary-700';
        case 'مؤتمر عالمي': return 'bg-slate-200 text-slate-800';
        case 'مؤتمر محلي': return 'bg-amber-100 text-amber-800';
        default: return 'bg-slate-100 text-slate-800';
      }
    }

    function addCommitteeMember() {
      const nameInput = document.getElementById("member-name-input");
      const roleInput = document.getElementById("member-role-input");
      const name = nameInput.value.trim();
      const role = roleInput.value;

      if (!name) {
        Swal.fire({
          icon: 'warning',
          title: 'يرجى إدخال اسم العضو أولاً',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      const newMember = {
        id: Date.now(),
        name: name,
        role: role
      };

      appState.committeeMembers.push(newMember);
      nameInput.value = "";
      renderCommitteeMembers();

      const Toast = Swal.mixin({
        toast: true,
        position: 'top-start',
        showConfirmButton: false,
        timer: 1500
      });
      Toast.fire({
        icon: 'success',
        title: `تمت إضافة (${name} - ${role}) إلى المحضر`
      });
    }

    function deleteCommitteeMember(id) {
      appState.committeeMembers = appState.committeeMembers.filter(m => m.id !== id);
      renderCommitteeMembers();
    }

    function renderCommitteeMembers() {
      const container = document.getElementById("members-display-container");
      if (!container) return;

      if (appState.committeeMembers.length === 0) {
        container.innerHTML = `
          <div class="col-span-full text-center py-4 text-slate-400 text-xs">
            <i class="fa-solid fa-users text-lg mb-1 block text-slate-300"></i>
            لم يتم إضافة أي عضو حتى الآن
          </div>
        `;
        return;
      }

      container.innerHTML = appState.committeeMembers.map(m => `
        <div class="bg-white border border-slate-200 rounded-xl p-3 shadow-sm relative flex flex-col justify-between group hover:border-primary-400 transition">
          <button type="button" data-member-delete="${Number(m.id) || 0}" title="حذف العضو" class="absolute top-2 left-2 text-slate-300 hover:text-rose-500 transition text-xs p-1">
            <i class="fa-solid fa-xmark"></i>
          </button>
          <div>
            <div class="flex items-center gap-1.5 mb-1.5">
              <span class="inline-block px-2 py-0.5 rounded text-[11px] font-bold ${m.role === 'رئيساً' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-sky-100 text-sky-800 border border-sky-200'}">
                ${escapeHtml(m.role)}
              </span>
            </div>
            <h5 class="text-xs sm:text-sm font-bold text-slate-800 pr-0.5">${escapeHtml(m.name)}</h5>
          </div>
          <div class="mt-3 pt-2 border-t border-dashed border-slate-200 text-[11px] text-slate-400">
            <span> .....................</span>
          </div>
        </div>
      `).join('');

      if (!container.dataset.memberDelegated) {
        container.dataset.memberDelegated = '1';
        container.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-member-delete]');
          if (!btn) return;
          const memberId = Number(btn.dataset.memberDelete);
          if (Number.isFinite(memberId)) deleteCommitteeMember(memberId);
        });
      }
    }

    function paginateResearchItems(items) {
      const n = items.length;
      if (n === 0) return [[]];

      if (n <= 4) {
        return [items];
      }

      const MAX_NORMAL = 5;
      const MAX_LAST = 3;

      let P = 2;
      while ((P - 1) * MAX_NORMAL + MAX_LAST < n) {
        P++;
      }

      let targetLast = Math.min(MAX_LAST, Math.max(2, Math.floor(n / P)));
      let remaining = n - targetLast;
      let normalPages = P - 1;

      let baseNormal = Math.floor(remaining / normalPages);
      let extra = remaining % normalPages;

      let pageSizes = [];
      for (let i = 0; i < normalPages; i++) {
        pageSizes.push(baseNormal + (i < extra ? 1 : 0));
      }
      pageSizes.push(targetLast);

      while (pageSizes[pageSizes.length - 1] > MAX_LAST || pageSizes[0] > MAX_NORMAL) {
        P++;
        targetLast = Math.min(MAX_LAST, Math.max(2, Math.floor(n / P)));
        remaining = n - targetLast;
        normalPages = P - 1;
        baseNormal = Math.floor(remaining / normalPages);
        extra = remaining % normalPages;
        pageSizes = [];
        for (let i = 0; i < normalPages; i++) {
          pageSizes.push(baseNormal + (i < extra ? 1 : 0));
        }
        pageSizes.push(targetLast);
      }

      const pages = [];
      let idx = 0;
      for (const size of pageSizes) {
        pages.push(items.slice(idx, idx + size));
        idx += size;
      }
      return pages;
    }

    function generateQrCodeDataUrl(url) {
      if (!url) return '';
      try {
        if (typeof qrcode !== 'undefined') {
          const qr = qrcode(0, 'M');
          qr.addData(url);
          qr.make();
          return qr.createDataURL(2, 0);
        }
      } catch (e) {
        console.warn("QR generation note:", e);
      }
      return '';
    }

    function buildPrintTableForChunk(chunkItems, startIdx = 0) {
      if (!chunkItems || chunkItems.length === 0) {
        return `<table style="width:100%;font-size:11px;border-collapse:collapse;text-align:center;"><tr><td colspan="12" style="padding:18px;text-align:center;color:#64748b;border:1px solid #cbd5e1;">لا توجد بيانات</td></tr></table>`;
      }
      const rows = chunkItems.map((item, idx) => {
        const displaySeq = (item.seq !== undefined && item.seq !== null && item.seq !== '' && !isNaN(item.seq)) ? item.seq : (startIdx + idx + 1);
        const displayCite = (item.citeScore !== undefined && item.citeScore !== null && String(item.citeScore).trim() !== '') ? String(item.citeScore).trim() : '-';
        const displayType = (item.researchType !== undefined && item.researchType !== null && String(item.researchType).trim() !== '') ? String(item.researchType).trim() : '-';
        const displayPublisher = getItemPublisher(item) || '-';
        return `
        <tr>
          <td style="border:1px solid #cbd5e1;padding:6px 3px;text-align:center;font-weight:700;background:#f8fafc;">${escapeHtml(displaySeq)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 7px;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(item.title)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 7px;text-align:right;color:#334155;">${escapeHtml(item.journal)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 5px;text-align:center;color:#334155;">${escapeHtml(displayPublisher)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;">${escapeHtml(item.journalCategory)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 3px;text-align:center;font-weight:700;">${escapeHtml(displayCite)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 3px;text-align:center;">${escapeHtml(displayType)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 7px;text-align:right;font-weight:700;color:#0369a1;">${escapeHtml(item.authorName)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 3px;text-align:center;">${escapeHtml(item.authorOrder)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 3px;text-align:center;font-family:monospace;">${escapeHtml(formatPublishDate(item.publishDate))}</td>
          <td style="border:1px solid #cbd5e1;padding:5px 3px;text-align:center;">
            ${(item.journalCategory && item.journalCategory !== 'مجلة عالمية' && item.journalCategory !== 'مؤتمر عالمي') ? `
              <div style="font-weight:700;font-size:10px;color:#475569;margin-bottom:2px;">
                ${escapeHtml(item.journalCategory)}
              </div>
              <div style="font-size:8.5px;color:#94a3b8;font-weight:600;">
                غير مشمول بالفحص
              </div>
            ` : `
              <div style="font-weight:800;font-size:10px;color:${isItemScopusCovered(item) ? '#15803d' : '#b91c1c'};margin-bottom:2px;">
                ${escapeHtml(item.scopusStatus || (isItemScopusCovered(item) ? 'ضمن تصنيف سكوباس' : 'خارج تصنيف سكوباس'))}
              </div>
              <div style="font-size:9.5px;color:#475569;font-weight:700;direction:rtl;">
                ${escapeHtml(item.scopusYears || 'غير مفهرسة')}
              </div>
            `}
          </td>
          <td style="border:1px solid #cbd5e1;padding:3px;text-align:center;vertical-align:middle;">
            ${item.link ? `
              <a href="${escapeHtml(sanitizeUrl(item.link))}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(item.link)}">
                <img src="${generateQrCodeDataUrl(item.link)}" alt="QR" style="width:34px;height:34px;display:inline-block;border:1px solid #cbd5e1;border-radius:3px;padding:1px;background:#fff;" />
              </a>
            ` : '<span style="color:#94a3b8;font-size:10px;">-</span>'}
          </td>
        </tr>
      `; }).join('');

      return `
        <table style="width:100%;font-size:11px;border-collapse:collapse;text-align:center;">
          <thead>
            <tr style="background:#0f172a;color:white;">
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:24px;">ت</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:right;width:21%;">عنوان البحث</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:right;width:13%;"> المجلة</th>
              <th style="border:1px solid #334155;padding:7px 4px;text-align:center;width:9%;">دار النشر</th>
              <th style="border:1px solid #334155;padding:7px 4px;text-align:center;width:8%;">صنف المجلة</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:6%;">CiteScore</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:6%;">صنف البحث</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:right;width:12%;">اسم التدريسي</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:7%;">تسلسل الباحث</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:6%;">تاريخ النشر</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:11%;">تصنيف سكوباس</th>
              <th style="border:1px solid #334155;padding:7px 3px;text-align:center;width:48px;">QR /LINK</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      `;
    }

    async function openPdfPrintWindow(generatedId) {
      showMiniLoader();
      try {
      let targetItems = appState.researchList;
      let targetDept = appState.selectedDepartment;

      if (generatedId && generatedId !== 'جديد') {
        const allRecords = (typeof getCombinedReportsList === 'function') ? getCombinedReportsList() : [];
        const found = allRecords.find(r => String(r.reportId).trim() === String(generatedId).trim());
        if (found && found.items && found.items.length > 0) {
          if (!targetItems || targetItems.length === 0 || generatedId !== appState.currentReportId) {
            targetItems = found.items;
            targetDept = found.department || targetDept;
          }
        }
      }

      if (!targetItems || targetItems.length === 0) {
        targetItems = appState.researchList || [];
      }
      const dept = targetDept || appState.selectedDepartment;

      const members = appState.committeeMembers;
      let membersHtml = '';
      if (members.length > 0) {
        const colW = Math.floor(100 / members.length);
        membersHtml = `
          <div class="signatures-section" style="margin-top:16px;page-break-inside:avoid;break-inside:avoid;">
            <table style="width:100%;border-collapse:collapse;text-align:center;">
              <tr>
                ${members.map(m => `
                  <td style="width:${colW}%;padding:8px 6px;text-align:center;vertical-align:top;page-break-inside:avoid;break-inside:avoid;">
                    <div style="font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:5px;">${escapeHtml(m.role)}</div>
                    <div style="font-size:12px;font-weight:700;color:#0369a1;margin-bottom:24px;">${escapeHtml(m.name)}</div>
                    <div style="font-size:11px;color:#334155;font-weight:600;"> .................................</div>
                  </td>
                `).join('')}
              </tr>
            </table>
          </div>
        `;
      } else {
        membersHtml = `
          <div class="signatures-section" style="margin-top:16px;page-break-inside:avoid;break-inside:avoid;">
            <table style="width:100%;border-collapse:collapse;text-align:center;">
              <tr>
                <td style="width:50%;padding:10px;text-align:center;vertical-align:top;page-break-inside:avoid;break-inside:avoid;">
                  <div style="font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:5px;">رئيساً</div>
                  <div style="font-size:12px;margin-bottom:24px;">.................................</div>
                  <div style="font-size:11px;color:#334155;"> .................................</div>
                </td>
                <td style="width:50%;padding:10px;text-align:center;vertical-align:top;page-break-inside:avoid;break-inside:avoid;">
                  <div style="font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:5px;">عضواً</div>
                  <div style="font-size:12px;margin-bottom:24px;">.................................</div>
                  <div style="font-size:11px;color:#334155;"> .................................</div>
                </td>
              </tr>
            </table>
          </div>
        `;
      }

      for (let i = 0; i < (targetItems || []).length; i++) {
        const it = targetItems[i];
        if (it.journalCategory !== "مجلة عالمية" && it.journalCategory !== "مؤتمر عالمي") {
          it.scopusStatus = it.journalCategory || "غير مشمولة";
          it.scopusYears = "غير مشمول بالفحص";
          it.isScopusCovered = false;
          it.notApplicable = true;
        } else if (!it.scopusStatus || !it.scopusYears || it.scopusYears === "غير مشمول بالفحص") {
          try {
            const sc = await fetchScopusCoverage(it.journal, it.journalCategory);
            it.scopusStatus = sc.status;
            it.scopusYears = sc.years;
            it.isScopusCovered = sc.isCovered;
            it.notApplicable = false;
          } catch(e) {}
        } else {
          it.isScopusCovered = isItemScopusCovered(it);
        }
      }

      const pagedChunks = paginateResearchItems(targetItems || []);
      const totalPages = pagedChunks.length;

      let runningStartIdx = 0;
      const pagesHtml = pagedChunks.map((chunk, pageIndex) => {
        const chunkStartIdx = runningStartIdx;
        runningStartIdx += chunk.length;
        const pageNum = pageIndex + 1;
        const isFirst = pageNum === 1;
        const isLast = pageNum === totalPages;

        return `
          <div class="pdf-page">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:2px solid #0284c7;padding-bottom:6px;">
              <div style="display:flex;align-items:center;gap:10px;">
                <img src="${window.UOK_LOGO || 'logo.png'}" style="width:42px;height:42px;object-fit:contain;border-radius:50%;border:1px solid #cbd5e1;padding:1px;background:#fff;" alt="شعار الكلية">
                <div>
                  <div style="font-size:11px;font-weight:800;color:#0f172a;">جامعة الكوفة - ${escapeHtml(appState.college ? appState.college.name : 'الكلية')}</div>
                  <div>
                    <span style="font-size:12px;font-weight:800;color:#0f172a;">رقم المحضر : </span>
                    <span style="font-size:12.5px;font-weight:800;color:#0369a1;font-family:monospace;">${escapeHtml(generatedId)}</span>
                  </div>
                </div>
              </div>
              <div style="font-size:11px;font-weight:700;color:#64748b;">
                صفحة ${pageNum} من ${totalPages}
              </div>
            </div>

            ${isFirst ? `
              <div style="background:#f8fafc;border:1px solid #cbd5e1;border-right:4px solid #0284c7;padding:9px 12px;margin-bottom:14px;border-radius:6px;">
                <p style="margin:0;font-size:12px;font-weight:800;color:#0f172a;line-height:1.9;text-align:right;">
                  البحوث المقدمة من تدريسي ${escapeHtml(dept)} والتي خضعت لتدقيق لجنة الرصانة لأغراض عملية تقييم الأداء للعام الدراسي 2025-2026
                </p>
              </div>
            ` : `
              <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:6px 12px;margin-bottom:12px;border-radius:4px;font-size:11.5px;font-weight:700;color:#475569;">
                قائمة البحوث المدققة - ${escapeHtml(dept)}
              </div>
            `}

            ${buildPrintTableForChunk(chunk, chunkStartIdx)}

            ${isLast ? membersHtml : ''}
          </div>
        `;
      }).join('');

      const printHtml = `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8">
  <title>محضر_رصانة_${escapeHtml(generatedId)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
      direction: rtl;
      background: #e2e8f0;
      color: #0f172a;
    }
    .toolbar {
      background: linear-gradient(135deg, #075985, #0284c7);
      color: white;
      text-align: center;
      padding: 14px 20px;
      font-size: 13.5px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      position: sticky;
      top: 0;
      z-index: 1000;
      box-shadow: 0 2px 10px rgba(0,0,0,0.15);
      font-family: 'Cairo', Arial;
    }
    .toolbar span { opacity: 0.9; }
    .toolbar button {
      background: white;
      color: #075985;
      border: none;
      padding: 8px 24px;
      border-radius: 8px;
      font-family: 'Cairo', Arial;
      font-weight: 800;
      font-size: 13.5px;
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(0,0,0,0.15);
      transition: background 0.2s;
    }
    .toolbar button:hover { background: #e0f2fe; }
    .pdf-page {
      background: white;
      max-width: 1080px;
      margin: 20px auto;
      padding: 24px 30px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.08);
      border-radius: 4px;
      box-sizing: border-box;
    }
    table { border-collapse: collapse; width: 100%; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    thead { display: table-header-group; }
    tbody { display: table-row-group; }
    .signatures-section {
      margin-top: 16px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
      width: 100%;
    }
    @media print {
      @page {
        size: A4 landscape;
        margin: 8mm 10mm;
      }
      .toolbar { display: none !important; }
      body { background: white; margin: 0; }
      .pdf-page {
        margin: 0 !important;
        padding: 4mm 6mm !important;
        box-shadow: none !important;
        max-width: none !important;
        border-radius: 0 !important;
        page-break-after: always !important;
        break-after: page !important;
      }
      .pdf-page:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      tr {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      .signatures-section {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>لحفظ الملف بصيغة : "Save as PDF"  احفظ</span>
    <button type="button" id="btn-do-print" style="display:inline-flex;align-items:center;gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg> حفظ PDF / طباعة</button>
  </div>
  ${pagesHtml}
</body>
</html>`;

      const printWindow = window.open('', '_blank', 'width=1200,height=850');
      if (!printWindow) {
        Swal.fire({
          icon: 'warning',
          title: 'النافذة  محجوبة',
          html: `<p style="font-family:Cairo,Arial;direction:rtl;font-size:13px;">يرجى السماح لهذا الموقع بفتح النوافذ المنبثقة ثم أعد الضغط على الزر.<br><small style="color:#64748b;">في المتصفح: انقر على أيقونة الحجب في شريط العنوان وارسم ← السماح</small></p>`,
          confirmButtonText: 'حسناً'
        });
        return;
      }
      printWindow.document.write(printHtml);
      printWindow.document.close();
      const btnDoPrint = printWindow.document.getElementById('btn-do-print');
      if (btnDoPrint) btnDoPrint.addEventListener('click', () => printWindow.print());
      if (printWindow.focus) printWindow.focus();
      } finally {
        hideMiniLoader();
      }
    }

    async function handleExportPdfOnly() {
      if (!appState.sessionToken || !appState.college) {
        Swal.fire({
          icon: 'warning',
          title: 'انتهت الجلسة',
          text: 'يرجى تسجيل الدخول   .',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      if (appState.researchList.length === 0) {
        Swal.fire({
          icon: 'warning',
          title: 'الجدول فارغ!',
          text: 'يرجى إضافة بحث واحد على الأقل قبل تصدير المحضر.',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      showMiniLoader();
      try {
      const collegeCode = (appState.college && appState.college.code) ? appState.college.code : 'UOK';
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      let generatedId = "";
      if (appState.isEditingReport && appState.editingReportId) {
        generatedId = appState.editingReportId;
      } else {
        generatedId = `UOK-${collegeCode}-${ymd}-${randomSuffix}`;
      }
      appState.currentReportId = generatedId;

      if (appState.scriptUrl) {
        try {
          const payload = {
            action: "save_report",
            token: appState.sessionToken,
            collegeId: appState.college.id,
            reportId: generatedId,
            department: appState.selectedDepartment,
            items: appState.researchList
          };
          const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
          });
          const data = await res.json().catch(() => null);
          if (data && data.ok === false) {
            console.warn("GAS save_report error:", data.error);
          }
        } catch (e) {
          console.warn("GAS sync:", e);
        }
      }

      saveReportToLocalStorage(generatedId, appState.selectedDepartment, appState.researchList);

      showSuccessModal(generatedId, appState.selectedDepartment);

      await openPdfPrintWindow(generatedId);

      currentInspectedReport = {
        reportId: generatedId,
        department: appState.selectedDepartment,
        academicYear: "2025-2026",
        date: new Date().toLocaleString('ar-IQ'),
        researchCount: appState.researchList.length,
        items: JSON.parse(JSON.stringify(appState.researchList))
      };
      printInspectionReport();

      if (appState.isEditingReport) {
        appState.isEditingReport = false;
        appState.editingReportId = null;
        hideEditingBanner();
      }
      } finally {
        hideMiniLoader();
      }
    }

    function saveReportToLocalStorage(reportId, dept, items) {
      const key = getCollegeArchiveKey();
      if (!key) return;
      let localArchive = [];
      try {
        localArchive = JSON.parse(localStorage.getItem(key) || '[]');
      } catch (e) { localArchive = []; }

      const now = new Date();
      const authors = [...new Set(items.map(i => i.authorName))].join(", ");
      const existingIdx = localArchive.findIndex(r => String(r.reportId).trim() === String(reportId).trim());

      const record = {
        reportId: reportId,
        collegeId: appState.college ? appState.college.id : '',
        collegeName: appState.college ? appState.college.name : '',
        createdAt: (existingIdx >= 0 && localArchive[existingIdx].createdAt) ? localArchive[existingIdx].createdAt : now.toLocaleString('ar-IQ'),
        updatedAt: now.toLocaleString('ar-IQ'),
        department: dept,
        academicYear: "2025-2026",
        researchCount: items.length,
        authors: authors,
        status: (existingIdx >= 0) ? "تم التعديل وإعادة التصدير" : "محضر مصدر",
        items: items
      };

      if (existingIdx >= 0) {
        localArchive[existingIdx] = Object.assign({}, localArchive[existingIdx], record);
      } else {
        localArchive.unshift(record);
      }
      localStorage.setItem(key, JSON.stringify(localArchive));
      updateNavReportsBadge();
    }

    function showSuccessModal(reportId, dept) {
      document.getElementById("modal-dept-label").textContent = `${dept}`;
      document.getElementById("modal-report-id").textContent = reportId;
      document.getElementById("modal-success").classList.remove("hidden");
    }

    function closeSuccessModal() {
      document.getElementById("modal-success").classList.add("hidden");
    }

    function copyReportId() {
      navigator.clipboard.writeText(appState.currentReportId).then(() => {
        Swal.fire({
          toast: true,
          position: 'top-start',
          icon: 'success',
          title: 'تم نسخ معرّف المحضر (ID)',
          showConfirmButton: false,
          timer: 1500
        });
      });
    }

    function downloadCurrentPDF() {
      const currentId = appState.currentReportId || document.getElementById("modal-report-id")?.textContent?.trim() || 'جديد';
      if (!appState.researchList || appState.researchList.length === 0) {
        const allRecords = (typeof getCombinedReportsList === 'function') ? getCombinedReportsList() : [];
        const found = allRecords.find(r => String(r.reportId).trim() === String(currentId).trim());
        if (found && found.items && found.items.length > 0) {
          openPdfPrintWindow(currentId);
          return;
        }
        Swal.fire({
          icon: 'warning',
          title: 'لا توجد بيانات للتحميل',
          text: 'أضف بحثاً واحداً على الأقل إلى الجدول قبل تنزيل الـ PDF.',
          confirmButtonText: 'حسناً'
        });
        return;
      }
      openPdfPrintWindow(currentId);
    }

    function downloadCurrentInspectionPDF() {
      const currentId = appState.currentReportId || document.getElementById("modal-report-id")?.textContent?.trim() || 'جديد';
      let targetItems = appState.researchList || [];
      let targetDept = appState.selectedDepartment;
      if (!targetItems || targetItems.length === 0) {
        const allRecords = (typeof getCombinedReportsList === 'function') ? getCombinedReportsList() : [];
        const found = allRecords.find(r => String(r.reportId).trim() === String(currentId).trim());
        if (found && found.items && found.items.length > 0) {
          targetItems = found.items;
          targetDept = found.department || targetDept;
        }
      }
      if (!targetItems || targetItems.length === 0) {
        Swal.fire({
          icon: 'warning',
          title: 'لا توجد بيانات ',
          text: 'أضف بحثاً واحداً على الأقل قبل تنزيل نتائج الفحص.',
          confirmButtonText: 'حسناً'
        });
        return;
      }
      currentInspectedReport = {
        reportId: currentId,
        department: targetDept,
        academicYear: "2025-2026",
        date: new Date().toLocaleString('ar-IQ'),
        researchCount: targetItems.length,
        items: JSON.parse(JSON.stringify(targetItems))
      };
      printInspectionReport();
    }


    function promptSettingsPassword() {
      if (!appState.sessionToken) {
        Swal.fire({ icon: 'warning', title: 'يرجى تسجيل الدخول أولاً', confirmButtonText: 'حسناً' });
        return;
      }
      Swal.fire({
        title: '',
        text: ':',
        input: 'password',
        inputAttributes: {
          autocapitalize: 'off',
          autocorrect: 'off',
          placeholder: 'enter the password ...'
        },
        showCancelButton: true,
        confirmButtonText: 'دخول',
        cancelButtonText: 'إلغاء',
        confirmButtonColor: '#0f172a',
        cancelButtonColor: '#64748b',
        showLoaderOnConfirm: true,
        preConfirm: async (pass) => {
          if (!pass || !pass.trim()) {
            Swal.showValidationMessage('يرجى إدخال كلمة المرور!');
            return false;
          }
          try {
            const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'verify_settings',
                token: appState.sessionToken,
                password: pass.trim()
              })
            });
            const data = await res.json();
            if (!data || !data.ok) {
              Swal.showValidationMessage((data && data.error) ? data.error : 'كلمة المرور  غير صحيحة!');
              return false;
            }
            return true;
          } catch (e) {
            Swal.showValidationMessage(' .');
            return false;
          }
        },
        allowOutsideClick: () => !Swal.isLoading()
      }).then((result) => {
        if (result.isConfirmed) {
          openSettingsModal();
        }
      });
    }

    function openArchiveModal() {
      document.getElementById("archive-password-input").value = "";
      document.getElementById("archive-auth-section").classList.remove("hidden");
      document.getElementById("archive-content-section").classList.add("hidden");
      document.getElementById("modal-archive").classList.remove("hidden");
    }

    function closeArchiveModal() {
      document.getElementById("modal-archive").classList.add("hidden");
    }

    async function verifyArchivePassword() {
      const enteredPass = document.getElementById("archive-password-input").value.trim().toUpperCase();
      if (!enteredPass || !appState.sessionToken || !appState.college) {
        Swal.fire({
          icon: 'error',
          title: 'رمز المرور غير صحيح!',
          text: 'يرجى إدخال رمز الكلية الصحيح.',
          confirmButtonText: 'إعادة المحاولة'
        });
        return;
      }

      try {
        const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: "verify_college_code",
            token: appState.sessionToken,
            collegeId: appState.college.id,
            code: enteredPass
          })
        });
        const data = await res.json();
        if (!data || !data.ok) {
          Swal.fire({
            icon: 'error',
            title: 'رمز المرور غير صحيح!',
            text: (data && data.error) ? data.error : 'لا تملك الصلاحية للوصول إلى سجل المحاضر.',
            confirmButtonText: 'إعادة المحاولة'
          });
          return;
        }
      } catch (e) {
        Swal.fire({
          icon: 'error',
          title: 'تعذر التحقق',
          text: 'حدث خطأ  .',
          confirmButtonText: 'حسناً'
        });
        return;
      }

      document.getElementById("archive-auth-section").classList.add("hidden");
      document.getElementById("archive-content-section").classList.remove("hidden");
      await fetchArchiveData();
    }

    async function fetchArchiveData() {
      const tbody = document.getElementById("archive-table-body");
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-slate-400"><i class="fa-solid fa-spinner fa-spin ml-2"></i> جاري استعادة المحاضر...</td></tr>`;

      let records = [];
      const key = getCollegeArchiveKey();

      if (appState.scriptUrl && appState.sessionToken && appState.college) {
        try {
          const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: "get_records",
              token: appState.sessionToken,
              collegeId: appState.college.id
            })
          });
          const data = await res.json();
          if (data && data.ok === false && data.unauthorized) {
            forceLogoutToLogin('انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.');
            return;
          }
          if (data && data.records) {
            records = data.records;

            if (data.items && Array.isArray(data.items)) {
              records = records.map(rec => {
                const recItems = data.items.filter(it =>
                  String(it.reportId).trim() === String(rec.reportId).trim()
                );
                return Object.assign({}, rec, { items: recItems });
              });
            }

            const localArchive = key ? JSON.parse(localStorage.getItem(key) || '[]') : [];
            const merged = mergeArchiveRecords(records, localArchive);
            if (key) localStorage.setItem(key, JSON.stringify(merged));
            records = merged;
          }
        } catch (e) {
          console.warn(" :", e);
        }
      }

      if (records.length === 0 && key) {
        try {
          records = JSON.parse(localStorage.getItem(key) || '[]');
        } catch (e) { records = []; }
      }

      appState.archiveData = records;
      renderArchiveTable(records);
    }

    function mergeArchiveRecords(serverRecords, localRecords) {
      const map = {};
      localRecords.forEach(function(r) { if (r.reportId) map[r.reportId] = r; });
      serverRecords.forEach(function(r) {
        if (r.reportId) {
          const existing = map[r.reportId];
          let mergedItems = (r.items && r.items.length > 0)
            ? r.items.map(function(srvIt, i) {
                const localMatch = existing && Array.isArray(existing.items)
                  ? (existing.items.find(function(li) { return String(li.title || '').trim() === String(srvIt.title || '').trim() && Number(li.seq) === Number(srvIt.seq); }) || existing.items[i])
                  : null;
                const resolvedPub = (localMatch && getItemPublisher(localMatch)) ? getItemPublisher(localMatch) : getItemPublisher(srvIt);
                return Object.assign({}, srvIt, { publisher: resolvedPub, issn: resolvedPub.slice(0, 50) });
              })
            : (existing && existing.items ? existing.items : []);
          map[r.reportId] = Object.assign({}, r, { items: mergedItems });
        }
      });
      return Object.values(map).sort(function(a, b) {
        return String(b.reportId).localeCompare(String(a.reportId));
      });
    }

    function renderArchiveTable(records) {
      const tbody = document.getElementById("archive-table-body");
      if (!records || records.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="7" class="text-center py-8 text-slate-400">
              <i class="fa-regular fa-folder-open text-2xl mb-1 block"></i>
              لا توجد أي محاضر مسجلة حتى الآن
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = records.map(rec => `
        <tr class="hover:bg-slate-50 transition border-b border-slate-100">
          <td class="py-2.5 px-3 font-mono font-bold text-primary-700">${escapeHtml(rec.reportId)}</td>
          <td class="py-2.5 px-3 text-slate-600">${escapeHtml(rec.createdAt || '-')}</td>
          <td class="py-2.5 px-3 font-bold text-slate-800">${escapeHtml(rec.department)}</td>
          <td class="py-2.5 px-3 text-center"><span class="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">${escapeHtml(rec.researchCount || (rec.items ? rec.items.length : '-'))}</span></td>
          <td class="py-2.5 px-3 text-slate-600 truncate max-w-[200px]">${escapeHtml(rec.authors || '-')}</td>
          <td class="py-2.5 px-3 text-center">
            <span class="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-semibold">
              <i class="fa-solid fa-circle-check text-[10px]"></i>
              ${escapeHtml(rec.status || 'معتمد')}
            </span>
          </td>
          <td class="py-2.5 px-3 text-center">
            <button type="button" data-archive-inspect="${escapeHtml(rec.reportId)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold border border-emerald-200 transition">
              <i class="fa-solid fa-microscope text-[10px]"></i>
              <span>فحص</span>
            </button>
          </td>
        </tr>
      `).join('');

      if (!tbody.dataset.delegated) {
        tbody.dataset.delegated = '1';
        tbody.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-archive-inspect]');
          if (!btn) return;
          openResearchCheckerFromArchive(btn.dataset.archiveInspect || '');
        });
      }
    }

    function openResearchCheckerFromArchive(reportId) {
      closeArchiveModal();
      openResearchCheckerModal(reportId);
    }

    function filterArchiveRecords() {
      const query = document.getElementById("archive-search-input").value.toLowerCase();
      const filtered = appState.archiveData.filter(r => 
        (r.reportId && r.reportId.toLowerCase().includes(query)) ||
        (r.department && r.department.toLowerCase().includes(query)) ||
        (r.authors && r.authors.toLowerCase().includes(query))
      );
      renderArchiveTable(filtered);
    }

    let currentInspectedReport = null;
    let previousActiveViewId = "step-main-form";

    function openResearchCheckerModal(prefillId) {
      const step1 = document.getElementById("step-select-department");
      const step2 = document.getElementById("step-main-form");
      const checkerView = document.getElementById("view-research-checker");
      const mainContainer = document.getElementById("main-container");

      if (step1 && !step1.classList.contains("hidden")) {
        previousActiveViewId = "step-select-department";
      } else if (step2 && !step2.classList.contains("hidden")) {
        previousActiveViewId = "step-main-form";
      }

      if (step1) step1.classList.add("hidden");
      if (step2) step2.classList.add("hidden");
      if (checkerView) checkerView.classList.remove("hidden");

      if (mainContainer) {
        mainContainer.classList.remove("max-w-7xl");
        mainContainer.classList.add("max-w-[96rem]");
      }

      renderCheckerRecentChips();

      if (prefillId) {
        document.getElementById("checker-report-id-input").value = prefillId;
        executeReportInspection();
      } else if (!document.getElementById("checker-report-id-input").value.trim() && appState.currentReportId) {
        document.getElementById("checker-report-id-input").value = appState.currentReportId;
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function closeResearchCheckerModal() {
      const checkerView = document.getElementById("view-research-checker");
      const mainContainer = document.getElementById("main-container");

      if (checkerView) checkerView.classList.add("hidden");

      if (mainContainer) {
        mainContainer.classList.add("max-w-[96rem]");
      }

      const targetView = document.getElementById(previousActiveViewId) || document.getElementById("step-main-form");
      if (targetView) {
        targetView.classList.remove("hidden");
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function renderCheckerRecentChips() {
      const container = document.getElementById("checker-recent-reports-chips");
      if (!container) return;

      let reports = [];
      try {
        const key = getCollegeArchiveKey();
        const stored = key ? localStorage.getItem(key) : null;
        if (stored) reports = JSON.parse(stored);
      } catch (e) {}

      if (reports.length === 0 && appState.archiveData && appState.archiveData.length > 0) {
        reports = appState.archiveData;
      }

      if (reports.length === 0) {
        container.innerHTML = `
          <span class="font-bold text-slate-500 flex items-center gap-1.5"><i class="fa-solid fa-clock-rotate-left text-slate-400"></i> قائمة المحاضر:</span>
          <span class="text-slate-400 text-xs italic">لا توجد محاضر  . .</span>
        `;
        return;
      }

      const recent = reports.slice(0, 5);
      const chipsHtml = recent.map(r => `
        <button type="button" data-checker-report="${escapeHtml(r.reportId)}" 
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 text-slate-700 text-xs transition shadow-2xs font-mono">
          <i class="fa-solid fa-file-invoice text-emerald-600 text-[10px]"></i>
          <span class="font-bold">${escapeHtml(r.reportId)}</span>
          <span class="text-[10px] text-slate-400">(${escapeHtml(r.department ? r.department.replace('قسم ', '') : '')})</span>
        </button>
      `).join('');

      container.innerHTML = `
        <span class="font-bold text-slate-500 flex items-center gap-1.5"><i class="fa-solid fa-clock-rotate-left text-slate-400"></i> قائمة المحاضر:</span>
        <div class="flex flex-wrap items-center gap-1.5">${chipsHtml}</div>
      `;

      if (!container.dataset.delegated) {
        container.dataset.delegated = '1';
        container.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-checker-report]');
          if (!btn) return;
          selectCheckerReport(btn.dataset.checkerReport || '');
        });
      }
    }

    function selectCheckerReport(reportId) {
      document.getElementById("checker-report-id-input").value = reportId;
      executeReportInspection();
    }

    async function executeReportInspection() {
      const queryId = document.getElementById("checker-report-id-input").value.trim();
      if (!queryId) {
        Swal.fire({
          icon: 'info',
          title: 'يرجى إدخال رقم المحضر',
          text: 'أدخل رقم المحضر (Report ID).',
          confirmButtonText: 'حسناً',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      showMiniLoader();
      try {
      let foundReport = null;
      const collegeKey = getCollegeArchiveKey();
      try {
        const stored = collegeKey ? localStorage.getItem(collegeKey) : null;
        if (stored) {
          const archive = JSON.parse(stored);
          foundReport = archive.find(r => r.reportId && r.reportId.toLowerCase() === queryId.toLowerCase())
                     || archive.find(r => r.reportId && r.reportId.toLowerCase().includes(queryId.toLowerCase()));
        }
      } catch (e) {}

      if (!foundReport && appState.archiveData && appState.archiveData.length > 0) {
        foundReport = appState.archiveData.find(r => r.reportId && r.reportId.toLowerCase() === queryId.toLowerCase())
                   || appState.archiveData.find(r => r.reportId && r.reportId.toLowerCase().includes(queryId.toLowerCase()));
      }

      if (!foundReport && appState.currentReportId &&
          (appState.currentReportId.toLowerCase() === queryId.toLowerCase() ||
           appState.currentReportId.toLowerCase().includes(queryId.toLowerCase()))) {
        foundReport = {
          reportId: appState.currentReportId,
          department: appState.selectedDepartment,
          academicYear: "2025-2026",
          date: new Date().toLocaleString('ar-IQ'),
          researchCount: appState.researchList.length,
          items: appState.researchList
        };
      }

      if (foundReport && (!foundReport.items || foundReport.items.length === 0) && appState.scriptUrl && appState.sessionToken && appState.college) {
        try {
          document.getElementById("checker-placeholder-state").classList.remove("hidden");
          document.getElementById("checker-content-report").classList.add("hidden");
          document.getElementById("checker-placeholder-state").querySelector("h4").textContent = "جاري جلب البيانات...";

          const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: "get_records", token: appState.sessionToken, collegeId: appState.college.id })
          });
          const data = await res.json();
          if (data && data.items && Array.isArray(data.items)) {
            const recItems = data.items.filter(it =>
              String(it.reportId).trim() === String(foundReport.reportId).trim()
            );
            foundReport = Object.assign({}, foundReport, { items: recItems });
            appState.archiveData = (appState.archiveData || []).map(r =>
              r.reportId === foundReport.reportId ? Object.assign({}, r, { items: recItems }) : r
            );
            try {
              if (collegeKey) {
                const localArc = JSON.parse(localStorage.getItem(collegeKey) || '[]');
                const updatedArc = localArc.map(r =>
                  r.reportId === foundReport.reportId ? Object.assign({}, r, { items: recItems }) : r
                );
                localStorage.setItem(collegeKey, JSON.stringify(updatedArc));
              }
            } catch(e2) {}
          }
          document.getElementById("checker-placeholder-state").querySelector("h4").textContent = " ادخل رقم المحضر ";
        } catch (e) {
          console.warn("تعذر جلب items من السيرفر:", e);
        }
      }

      if (!foundReport && appState.scriptUrl && appState.sessionToken && appState.college) {
        try {
          document.getElementById("checker-placeholder-state").classList.remove("hidden");
          document.getElementById("checker-content-report").classList.add("hidden");
          document.getElementById("checker-placeholder-state").querySelector("h4").textContent = "جاري البحث   ...";

          const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: "get_records", token: appState.sessionToken, collegeId: appState.college.id })
          });
          const data = await res.json();
          if (data && data.records) {
            const remoteRec = data.records.find(r => r.reportId && r.reportId.toLowerCase() === queryId.toLowerCase())
                           || data.records.find(r => r.reportId && r.reportId.toLowerCase().includes(queryId.toLowerCase()));
            if (remoteRec && data.items) {
              const recItems = data.items.filter(it =>
                String(it.reportId).trim() === String(remoteRec.reportId).trim()
              );
              foundReport = Object.assign({}, remoteRec, { items: recItems });
              appState.archiveData = mergeArchiveRecords(data.records.map(rec => {
                const its = (data.items || []).filter(it => String(it.reportId).trim() === String(rec.reportId).trim());
                return Object.assign({}, rec, { items: its });
              }), collegeKey ? JSON.parse(localStorage.getItem(collegeKey) || '[]') : []);
              if (collegeKey) localStorage.setItem(collegeKey, JSON.stringify(appState.archiveData));
            }
          }
          document.getElementById("checker-placeholder-state").querySelector("h4").textContent = "بانتظار إدخال رقم المحضر للفحص";
        } catch (e) {
          console.warn("تعذر البحث :", e);
        }
      }

      if (!foundReport) {
        document.getElementById("checker-placeholder-state").classList.remove("hidden");
        document.getElementById("checker-content-report").classList.add("hidden");
        document.getElementById("btn-print-inspection-report").classList.add("hidden");
        Swal.fire({
          icon: 'warning',
          title: 'لم يتم العثور على المحضر',
          html: `<p style="direction:rtl;font-size:13px;line-height:1.7;">لم يتم العثور على محضر برقم:<br><code style="background:#f1f5f9;color:#0284c7;padding:2px 8px;border-radius:4px;font-weight:bold;">${escapeHtml(queryId)}</code><br><br><small style="color:#64748b;">تأكد من كتابة الرقم بدقة، أو اختر من قائمة المحاضر المصدرة مؤخراً أسفل شريط البحث.</small></p>`,
          confirmButtonText: 'حسناً',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      await renderInspectionResults(foundReport);
      } finally {
        hideMiniLoader();
      }
    }

    async function inspectCurrentActiveTable() {
      if (!appState.researchList || appState.researchList.length === 0) {
        Swal.fire({
          icon: 'info',
          title: 'الجدول الحالي فارغ',
          text: 'يرجى إضافة بحوث أولاً في استمارة الإدخال ليتم فحصها.',
          confirmButtonText: 'حسناً',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      const activeReport = {
        reportId: appState.currentReportId || "محضر حالي (قيد التعديل)",
        department: appState.selectedDepartment,
        academicYear: "2025-2026",
        date: "الآن (مسودة نشطة)",
        researchCount: appState.researchList.length,
        items: appState.researchList
      };

      document.getElementById("checker-report-id-input").value = activeReport.reportId;
      showMiniLoader();
      try {
        await renderInspectionResults(activeReport);
      } finally {
        hideMiniLoader();
      }
    }

    async function renderInspectionResults(report) {
      showMiniLoader();
      try {
      currentInspectedReport = report;
      const items = report.items || [];

      document.getElementById("checker-placeholder-state").classList.add("hidden");
      document.getElementById("checker-content-report").classList.remove("hidden");
      document.getElementById("btn-print-inspection-report").classList.remove("hidden");

      const now = new Date();
      document.getElementById("checker-inspect-time").textContent = `${now.toLocaleDateString('ar-IQ')} ${now.toLocaleTimeString('ar-IQ')}`;

      const total = items.length;
      const localCount = items.filter(i => (i.journalCategory || '').includes('محلية')).length;
      const arabCount = items.filter(i => (i.journalCategory || '').includes('عربية')).length;
      const intlCount = items.filter(i => (i.journalCategory || '').includes('عالمية')).length;
      const confCount = items.filter(i => (i.journalCategory || '').includes('مؤتمر')).length;
      const withLinkCount = items.filter(i => i.link && i.link.trim().length > 0).length;

      const summaryCard = document.getElementById("checker-report-summary-card");
      summaryCard.innerHTML = `
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-4">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center text-2xl">
              <i class="fa-solid fa-clipboard-check"></i>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <span class="text-xs text-slate-400 font-semibold">رقم المحضر:</span>
                <span class="font-mono font-bold text-sm sm:text-base text-primary-700 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200">${escapeHtml(report.reportId)}</span>
              </div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 mt-1">نتائج الفحص</h3>
            </div>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <span class="bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg border border-emerald-200 font-bold">
              ${total} بحث تم تدقيقه
            </span>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div class="bg-slate-50/80 border border-slate-200 p-2.5 rounded-xl text-center">
            <span class="text-slate-500 font-semibold block text-[11px] mb-1">إجمالي البحوث / المؤتمرات</span>
            <span class="font-extrabold text-slate-900 text-base font-mono">${total}</span>
          </div>
          <div class="bg-slate-50/80 border border-slate-200 p-2.5 rounded-xl text-center">
            <span class="text-slate-500 font-semibold block text-[11px] mb-1">مجلات محلية</span>
            <span class="font-extrabold text-primary-800 text-base font-mono">${localCount}</span>
          </div>
          <div class="bg-slate-50/80 border border-slate-200 p-2.5 rounded-xl text-center">
            <span class="text-slate-500 font-semibold block text-[11px] mb-1">مجلات عربية</span>
            <span class="font-extrabold text-primary-800 text-base font-mono">${arabCount}</span>
          </div>
          <div class="bg-slate-50/80 border border-slate-200 p-2.5 rounded-xl text-center">
            <span class="text-slate-500 font-semibold block text-[11px] mb-1">مجلات عالمية</span>
            <span class="font-extrabold text-primary-800 text-base font-mono">${intlCount}</span>
          </div>
          <div class="bg-slate-50/80 border border-slate-200 p-2.5 rounded-xl text-center col-span-2 sm:col-span-1">
            <span class="text-slate-500 font-semibold block text-[11px] mb-1 font-mono">Check Link Status</span>
            <span class="font-extrabold text-primary-800 text-base font-mono">${withLinkCount}</span>
          </div>
        </div>
      `;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.journalCategory !== "مجلة عالمية" && it.journalCategory !== "مؤتمر عالمي") {
          it.scopusStatus = it.journalCategory || "غير مشمولة";
          it.scopusYears = "غير مشمول بالفحص";
          it.isScopusCovered = false;
          it.notApplicable = true;
        } else if (!it.scopusStatus || !it.scopusYears || it.scopusYears === "غير مشمول بالفحص") {
          try {
            const sc = await fetchScopusCoverage(it.journal, it.journalCategory);
            it.scopusStatus = sc.status;
            it.scopusYears = sc.years;
            it.isScopusCovered = sc.isCovered;
            it.notApplicable = false;
          } catch(e) {}
        } else {
          it.isScopusCovered = isItemScopusCovered(it);
        }
      }

      const tbody = document.getElementById("checker-table-body");
      if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center py-8 text-slate-400">لا توجد بحوث مسجلة في هذا المحضر.</td></tr>`;
        return;
      }

      tbody.innerHTML = items.map((item, idx) => {
        const isLocal = (item.journalCategory || '').includes('محلية');
        const isArab = (item.journalCategory || '').includes('عربية');
        const isIntl = (item.journalCategory || '').includes('عالمية');
        const isIntlConf = (item.journalCategory || '').includes('مؤتمر عالمي');
        const isLocalConf = (item.journalCategory || '').includes('مؤتمر محلي');
        const hasIasjLink = item.link && (item.link.includes('iasj.mohesr.gov.iq') || item.link.includes('iasj.net'));
        const iasjMatch = (!isIntl && !isArab || hasIasjLink) && (typeof findIasjJournal === 'function') ? findIasjJournal(item.journal) : null;
        const predatoryCheck = (typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(item.journal) : null;
        const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent('"' + (item.title || '').trim() + '"')}`;
        const cleanJournalTitle = (item.journal || '').replace(/[–—_\-\/\\()\[\]«»]/g, ' ').replace(/\s+/g, ' ').trim();

        let iasjCellHtml = '';
        if ((isIntl || isArab) && !hasIasjLink) {
          iasjCellHtml = `
            <div class="text-center">
              <span class="text-slate-500 font-semibold text-[11px] block">${isArab ? 'مجلة عربية' : 'مجلة عالمية'}</span>
              <span class="text-[10px] text-slate-400">*</span>
            </div>
          `;
        } else if (iasjMatch) {
          iasjCellHtml = `
            <div class="flex flex-col items-center gap-1.5">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-300" title="${escapeHtml(iasjMatch.journal.ar)} - ${escapeHtml(iasjMatch.journal.en)}">
                <i class="fa-solid fa-circle-check text-emerald-600"></i> ضمن موقع المجلات العراقية (#${escapeHtml(iasjMatch.journal.id)})
              </span>
              <a href="${escapeHtml(sanitizeUrl(iasjMatch.directUrl))}" target="_blank" rel="noopener noreferrer"
                 class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold transition shadow-2xs"
                 title="الانتقال المباشر للصفحة الرسمية للمجلة في بوابة وزارة التعليم العالي ">
                <i class="fa-solid fa-arrow-up-right-from-square text-[9px]"></i>
                <span>اضغط  لعرض موقع المجلة</span>
              </a>
            </div>
          `;
        } else if (isLocal || hasIasjLink) {
          iasjCellHtml = `
            <div class="flex flex-col items-center gap-1.5">
              ${hasIasjLink ? `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold text-[10px] border border-sky-300">
                  <i class="fa-solid fa-landmark"></i> الرجاء التاكد من المدخلات الخاصة بهذا البحث 
                </span>
              ` : `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px] border border-amber-300">
                  مجلة محلية (يتوجب الفحص اليدوي)
                </span>
              `}
              <a href="https://www.google.com/search?q=site:iasj.mohesr.gov.iq+%22${encodeURIComponent(cleanJournalTitle)}%22" target="_blank" rel="noopener noreferrer" 
                 class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold transition shadow-2xs"
                 title="   في       ">
                <i class="fa-solid fa-magnifying-glass text-[9px]"></i>
                <span>بوابة المجلات المحلية</span>
                <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-75"></i>
              </a>
              <a href="https://iasj.mohesr.gov.iq/journals/journals" target="_blank" rel="noopener noreferrer" 
                 class="text-[9px] text-slate-400 hover:text-slate-600 hover:underline">
                دليل مجلات الوزارة (${typeof IASJ_MASTER_JOURNALS !== 'undefined' ? IASJ_MASTER_JOURNALS.length : 504} مجلة)
              </a>
            </div>
          `;
        } else {
          iasjCellHtml = `
            <div class="text-center">
              <span class="text-slate-500 text-[11px]">${escapeHtml(item.journalCategory || 'مؤتمر')}</span>
            </div>
          `;
        }

        let predatoryCellHtml = '';
        if (predatoryCheck && predatoryCheck.isPredatory) {
          predatoryCellHtml = `
            <div class="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-rose-50 border border-rose-300 shadow-2xs">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px] shadow-sm animate-pulse" title="تحذير: مدرجة ضمن القوائم المرفوضة">
                <i class="fa-solid fa-triangle-exclamation"></i> مجلة / دار نشر مرفوضة
              </span>
              <span class="text-[10px] text-rose-900 font-bold text-center leading-tight">
                ${escapeHtml(predatoryCheck.sourceName)}
              </span>
              <a href="${escapeHtml(sanitizeUrl(predatoryCheck.sourceUrl))}" target="_blank" rel="noopener noreferrer"
                 class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[10px] font-bold transition shadow-xs mt-0.5"
                 title="الانتقال المباشر إلى الموقع">
                <i class="fa-solid fa-arrow-up-right-from-square text-[9px]"></i>
                <span>عرض</span>
              </a>
            </div>
          `;
        } else if (isIntl || isArab || isIntlConf) {
          predatoryCellHtml = `
            <div class="flex flex-col items-center gap-1">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]" title="لم يتم العثور على المجلة ضمن السجلات المفترسة المعروفة">
                <i class="fa-solid fa-shield-halved text-emerald-600"></i> ${isIntlConf ? 'مؤتمر عالمي معتمد' : 'مجلة معتمدة'} 
              </span>
            </div>
          `;
        } else {
          predatoryCellHtml = `
            <div class="text-center">
              <span class="text-slate-400 text-[10px]">مجلة محلية </span>
            </div>
          `;
        }

        let verdictBadge = '';
        if (predatoryCheck && predatoryCheck.isPredatory) {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
              <i class="fa-solid fa-ban text-rose-600"></i> مجلة مرفوضة
            </span>
          `;
        } else if (isArab) {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-300">
              <i class="fa-solid fa-earth-africa text-teal-600"></i> منشور في مجلة عربية
            </span>
          `;
        } else if (isIntl) {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-300">
              <i class="fa-solid fa-globe text-sky-600"></i> منشور في مجلة عالمية
            </span>
          `;
        } else if (iasjMatch || hasIasjLink) {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
              <i class="fa-solid fa-circle-check text-emerald-600"></i> مجلة معتمدة
            </span>
          `;
        } else if (isLocal) {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
              <i class="fa-solid fa-triangle-exclamation text-amber-600"></i> التدقيق مطلوب !  
            </span>
          `;
        } else {
          verdictBadge = `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
              <i class="fa-solid fa-file-lines text-slate-500"></i> وقائع مؤتمر
            </span>
          `;
        }

        return `
          <tr class="hover:bg-slate-50/80 transition">
            <td class="py-3 px-3 text-center font-bold font-mono text-slate-600 bg-slate-50/50">${escapeHtml(item.seq || (idx + 1))}</td>
            <td class="py-3 px-3">
              <div class="font-bold text-slate-900 leading-snug mb-1">${escapeHtml(item.title)}</div>
              <div class="flex items-center gap-2 text-[11px] text-slate-500">
                <span class="text-primary-700 font-semibold"><i class="fa-solid fa-user-pen ml-1"></i>${escapeHtml(item.authorName)}</span>
                <span>• تسلسل: ${escapeHtml(item.authorOrder)}</span>
                <span>• تاريخ: ${escapeHtml(formatPublishDate(item.publishDate))}</span>
              </div>
            </td>
            <td class="py-3 px-3">
              <div class="font-bold text-slate-800">${escapeHtml(item.journal)}</div>
              <div class="flex items-center gap-1.5 mt-1">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">${escapeHtml(item.journalCategory)}</span>
                ${item.citeScore ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">CS: ${escapeHtml(item.citeScore)}</span>` : ''}
              </div>
            </td>
            <td class="py-3 px-3 text-center">
              ${(() => {
                const pubRes = getPublisherApprovalResult(item);
                return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${pubRes.isApproved ? 'bg-emerald-50 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'}">${escapeHtml(pubRes.label)}</span>`;
              })()}
            </td>
            <td class="py-3 px-3 text-center">
              ${(item.journalCategory && item.journalCategory !== 'مجلة عالمية' && item.journalCategory !== 'مؤتمر عالمي') ? `
                <div class="flex flex-col items-center justify-center">
                  <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                    <i class="fa-solid fa-circle-minus text-slate-400 text-[10px]"></i>
                    ${escapeHtml(item.journalCategory)}
                  </span>
                  <span class="text-[10px] text-slate-400 font-semibold mt-1">
                    غير مشمول بالفحص
                  </span>
                </div>
              ` : `
                <div class="flex flex-col items-center justify-center">
                  <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isItemScopusCovered(item) ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'}">
                    <i class="fa-solid ${isItemScopusCovered(item) ? 'fa-circle-check text-emerald-600' : 'fa-circle-xmark text-rose-600'} text-[10px]"></i>
                    ${escapeHtml(item.scopusStatus || (isItemScopusCovered(item) ? 'ضمن تصنيف سكوباس' : 'خارج تصنيف سكوباس'))}
                  </span>
                  <span class="text-[10px] text-slate-500 font-semibold mt-1 font-mono">
                    ${escapeHtml(item.scopusYears || 'غير مفهرسة')}
                  </span>
                </div>
              `}
            </td>
            <td class="py-3 px-3 text-center">${iasjCellHtml}</td>
            <td class="py-3 px-3 text-center">${predatoryCellHtml}</td>
            <td class="py-3 px-3 text-center">
              <div class="flex flex-col items-center justify-center">
                ${item.link ? `
                  <a href="${escapeHtml(sanitizeUrl(item.link))}" target="_blank" rel="noopener noreferrer"
                     class="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold shadow-2xs hover:shadow transition active:scale-95"
                     title="الانتقال المباشر لرابط البحث أو المجلة">
                    <i class="fa-solid fa-arrow-up-right-from-square text-[9px]"></i>
                    <span>رابط البحث</span>
                  </a>
                ` : '<span class="text-[10px] text-slate-400">لا يوجد رابط مدخل</span>'}
              </div>
            </td>
            <td class="py-3 px-3 text-center">
              <a href="${escapeHtml(scholarUrl)}" target="_blank" rel="noopener noreferrer"
                 class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-primary-700 text-[10px] font-bold transition border border-slate-200 shadow-2xs">
                <i class="fa-brands fa-google text-amber-500"></i>
                <span>بحث في  Scholar</span>
                <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-60"></i>
              </a>
            </td>
            <td class="py-3 px-3 text-center">${verdictBadge}</td>
          </tr>
        `;
      }).join('');

      } finally {
        hideMiniLoader();
      }
    }

    function printInspectionReport() {
      if (!currentInspectedReport) {
        Swal.fire({
          icon: 'info',
          title: 'لا يوجد تقرير مفحوص حالياً',
          text: 'يرجى إدخال رقم المحضر وفحصه أولاً قبل الطباعة.',
          confirmButtonText: 'حسناً',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      showMiniLoader();
      try {
      const report = currentInspectedReport;
      const items = report.items || [];
      const now = new Date();
      const timestampStr = `${now.toLocaleDateString('ar-IQ')} ${now.toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}`;

      const total = items.length;
      const localCount = items.filter(i => (i.journalCategory || '').includes('محلية')).length;
      const arabCount = items.filter(i => (i.journalCategory || '').includes('عربية')).length;
      const intlCount = items.filter(i => (i.journalCategory || '').includes('عالمية')).length;
      const predatoryItems = items.filter(i => {
        const p = (typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(i.journal) : null;
        const pubRes = getPublisherApprovalResult(i);
        return (p && p.isPredatory) || !pubRes.isApproved;
      });
      const predatoryCount = predatoryItems.length;

      const rowHtmlList = items.map((item, idx) => {
        const isLocal = (item.journalCategory || '').includes('محلية');
        const isArab = (item.journalCategory || '').includes('عربية');
        const isIntl = (item.journalCategory || '').includes('عالمية');
        const isIntlConf = (item.journalCategory || '').includes('مؤتمر عالمي');
        const isLocalConf = (item.journalCategory || '').includes('مؤتمر محلي');
        const hasIasjLink = item.link && (item.link.includes('iasj.mohesr.gov.iq') || item.link.includes('iasj.net'));
        const iasjMatch = (!isIntl && !isArab || hasIasjLink) && (typeof findIasjJournal === 'function') ? findIasjJournal(item.journal) : null;
        const predatoryCheck = (typeof checkPredatoryStatus === 'function') ? checkPredatoryStatus(item.journal) : null;
        const pubRes = getPublisherApprovalResult(item);
        const pubDate = formatPublishDate(item.publishDate);

        let iasjText = '-';
        let iasjBadgeStyle = 'color:#64748b;background:#f1f5f9;';
        if (isIntlConf) {
          iasjText = 'مؤتمر عالمي معتمد';
          iasjBadgeStyle = 'color:#0369a1;background:#f0f9ff;font-weight:bold;';
        } else if ((isIntl || isArab) && !hasIasjLink) {
          iasjText = isArab ? 'مجلة عربية' : 'مجلة عالمية';
          iasjBadgeStyle = isArab ? 'color:#0f766e;background:#f0fdfa;' : 'color:#0284c7;background:#f0f9ff;';
        } else if (iasjMatch) {
          iasjText = `مجلة محلية معتمدة  (#${iasjMatch.journal.id})`;
          iasjBadgeStyle = 'color:#065f46;background:#ecfdf5;font-weight:bold;';
        } else if (isLocal || hasIasjLink) {
          iasjText = 'مجلة محلية ';
          iasjBadgeStyle = 'color:#92400e;background:#fffbeb;';
        }

        let predatoryText = 'مجلة معتمدة';
        let predatoryBadgeStyle = 'color:#065f46;background:#ecfdf5;';
        if (predatoryCheck && predatoryCheck.isPredatory) {
          predatoryText = `! مفترسة: ${predatoryCheck.sourceName || ''}`;
          predatoryBadgeStyle = 'color:#991b1b;background:#fef2f2;font-weight:bold;';
        } else if (!pubRes.isApproved) {
          predatoryText = 'مجلة مرفوضة';
          predatoryBadgeStyle = 'color:#991b1b;background:#fef2f2;font-weight:bold;';
        } else if (isIntl || isArab) {
          predatoryText = 'مجلة معتمدة';
          predatoryBadgeStyle = 'color:#065f46;background:#ecfdf5;';
        } else if (isIntlConf) {
          predatoryText = 'ضمن المؤتمرات العالمية';
          predatoryBadgeStyle = 'color:#0369a1;background:#f0f9ff;';
        } else if (isLocalConf) {
          predatoryText = 'ضمن المؤتمرات المحلية';
          predatoryBadgeStyle = 'color:#475569;background:#f1f5f9;';
        } else {
          predatoryText = 'ضمن المجلات المحلية';
          predatoryBadgeStyle = 'color:#64748b;background:#f8fafc;';
        }

        let verdictText = 'منشور في مجلة عالمية';
        let verdictBadgeStyle = 'color:#075985;background:#f0f9ff;font-weight:bold;';
        if ((predatoryCheck && predatoryCheck.isPredatory) || !pubRes.isApproved) {
          verdictText = 'مجلة مرفوضة';
          verdictBadgeStyle = 'color:#991b1b;background:#fee2e2;font-weight:bold;';
        } else if (isArab) {
          verdictText = 'منشور في مجلة عربية';
          verdictBadgeStyle = 'color:#0f766e;background:#f0fdfa;font-weight:bold;';
        } else if (isIntl) {
          verdictText = 'منشور في مجلة عالمية';
          verdictBadgeStyle = 'color:#075985;background:#f0f9ff;font-weight:bold;';
        } else if (iasjMatch || hasIasjLink) {
          verdictText = 'مجلة موثوقة ';
          verdictBadgeStyle = 'color:#065f46;background:#ecfdf5;font-weight:bold;';
        } else if (isLocal) {
          verdictText = 'يوجد خطأ في المدخلات يجب التحقق!';
          verdictBadgeStyle = 'color:#92400e;background:#fef3c7;font-weight:bold;';
        } else {
          verdictText = 'وقائع مؤتمر';
          verdictBadgeStyle = 'color:#475569;background:#f1f5f9;';
        }

        return `
          <tr style="page-break-inside:avoid;break-inside:avoid;${idx % 2 === 0 ? 'background:#ffffff;' : 'background:#f8fafc;'}">
            <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;font-weight:bold;font-family:monospace;font-size:11px;">${escapeHtml(item.seq || (idx + 1))}</td>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;vertical-align:top;">
              <div style="font-weight:800;color:#0f172a;font-size:11.5px;line-height:1.4;margin-bottom:3px;">${escapeHtml(item.title)}</div>
              <div style="font-size:10.5px;color:#475569;">
                <span style="font-weight:700;color:#0369a1;">${escapeHtml(item.authorName)}</span> • تسلسل: ${escapeHtml(item.authorOrder || '1')} • تاريخ: <span style="font-family:monospace;font-weight:bold;">${escapeHtml(pubDate)}</span>
              </div>
            </td>
            <td style="border:1px solid #cbd5e1;padding:6px 6px;vertical-align:top;font-size:11px;">
              <div style="font-weight:700;color:#1e293b;">${escapeHtml(item.journal)}</div>
              <div style="font-size:10px;color:#64748b;margin-top:2px;">
                <span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#e2e8f0;font-weight:600;">${escapeHtml(item.journalCategory || '-')}</span>
                ${item.citeScore ? `<span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#dbeafe;color:#1e40af;font-weight:700;font-family:monospace;margin-right:3px;">CS: ${escapeHtml(item.citeScore)}</span>` : ''}
              </div>
            </td>
            <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;vertical-align:middle;font-size:10.5px;">
              ${(() => {
                const pubRes = getPublisherApprovalResult(item);
                const pubStyle = pubRes.isApproved ? 'color:#065f46;background:#ecfdf5;font-weight:bold;' : 'color:#991b1b;background:#fee2e2;font-weight:bold;';
                return `<span style="display:inline-block;padding:2px 6px;border-radius:6px;${pubStyle}">${escapeHtml(pubRes.label)}</span>`;
              })()}
            </td>
            <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;vertical-align:middle;font-size:10.5px;">
              ${(item.journalCategory && item.journalCategory !== 'مجلة عالمية' && item.journalCategory !== 'مؤتمر عالمي') ? `
                <div style="font-weight:700;font-size:10px;color:#475569;margin-bottom:2px;">
                  ${escapeHtml(item.journalCategory)}
                </div>
                <div style="font-size:8.5px;color:#94a3b8;font-weight:600;">
                  غير مشمول بالفحص
                </div>
              ` : `
                <div style="font-weight:800;font-size:10px;color:${isItemScopusCovered(item) ? '#15803d' : '#b91c1c'};margin-bottom:2px;">
                  ${escapeHtml(item.scopusStatus || (isItemScopusCovered(item) ? 'ضمن تصنيف سكوباس' : 'خارج تصنيف سكوباس'))}
                </div>
                <div style="font-size:9.5px;color:#475569;font-weight:700;direction:rtl;">
                  ${escapeHtml(item.scopusYears || 'غير مفهرسة')}
                </div>
              `}
            </td>
            <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;vertical-align:middle;font-size:10.5px;">
              <span style="display:inline-block;padding:2px 6px;border-radius:6px;${predatoryBadgeStyle}">${escapeHtml(predatoryText)}</span>
            </td>
            <td style="border:1px solid #cbd5e1;padding:6px 4px;text-align:center;vertical-align:middle;font-size:10.5px;">
              <span style="display:inline-block;padding:3px 8px;border-radius:6px;${verdictBadgeStyle}">${escapeHtml(verdictText)}</span>
            </td>
          </tr>
        `;
      });

      const inspectPages = (function(allRows) {
        const n = allRows.length;
        if (n <= 5) return [allRows];
        if (n === 6) return [allRows.slice(0, 4), allRows.slice(4)];
        let P = 2;
        while ((P - 1) * 6 + 4 < n) P++;
        const targetLast = Math.min(4, Math.max(2, Math.floor(n / P)));
        const remaining = n - targetLast;
        const normalPages = P - 1;
        const baseNormal = Math.floor(remaining / normalPages);
        const extra = remaining % normalPages;
        const pages = [];
        let cursor = 0;
        for (let i = 0; i < normalPages; i++) {
          const sz = baseNormal + (i < extra ? 1 : 0);
          pages.push(allRows.slice(cursor, cursor + sz));
          cursor += sz;
        }
        pages.push(allRows.slice(cursor));
        return pages;
      })(rowHtmlList);

      const members = appState.committeeMembers || [];
      let signaturesHtml = '';
      if (members.length > 0) {
        const colW = Math.floor(100 / members.length);
        signaturesHtml = `
          <table style="width:100%;border-collapse:collapse;text-align:center;margin-top:24px;page-break-inside:avoid;break-inside:avoid;">
            <tr>
              ${members.map(m => `
                <td style="width:${colW}%;padding:6px;vertical-align:top;">
                  <div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:4px;">${escapeHtml(m.role)}</div>
                  <div style="font-size:11.5px;font-weight:700;color:#0369a1;margin-bottom:20px;">${escapeHtml(m.name)}</div>
                  <div style="font-size:10.5px;color:#475569;">: ...........................</div>
                </td>
              `).join('')}
            </tr>
          </table>
        `;
      } else {
        signaturesHtml = `
          <table style="width:100%;border-collapse:collapse;text-align:center;margin-top:24px;page-break-inside:avoid;break-inside:avoid;">
            <tr>
              <td style="width:50%;padding:6px;vertical-align:top;">
                <div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:4px;">رئيس اللجنة </div>
                <div style="font-size:11.5px;color:#0369a1;margin-bottom:20px;">.................................</div>
                <div style="font-size:10.5px;color:#475569;"> ...........................</div>
              </td>
              <td style="width:50%;padding:6px;vertical-align:top;">
                <div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:4px;">عضو اللجنة </div>
                <div style="font-size:11.5px;color:#0369a1;margin-bottom:20px;">.................................</div>
                <div style="font-size:10.5px;color:#475569;"> ...........................</div>
              </td>
            </tr>
          </table>
        `;
      }

      const printWindowHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>نتائج الفحص - ${escapeHtml(report.reportId)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
      direction: rtl;
      background: #f1f5f9;
      color: #0f172a;
      padding: 0;
      margin: 0;
    }
    .toolbar {
      background: linear-gradient(135deg, #065f46, #047857);
      color: white;
      text-align: center;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      position: sticky;
      top: 0;
      z-index: 1000;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
      font-family: 'Cairo', Arial;
    }
    .toolbar span { font-size: 13px; font-weight: 600; opacity: 0.95; }
    .toolbar button {
      background: white;
      color: #065f46;
      border: none;
      padding: 7px 22px;
      border-radius: 8px;
      font-family: 'Cairo', Arial;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
      transition: all 0.2s;
    }
    .toolbar button:hover {
      background: #f0fdf4;
      transform: translateY(-1px);
    }
    .page-container {
      max-width: 1100px;
      margin: 20px auto;
      background: white;
      padding: 24px 30px;
      border-radius: 12px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.06);
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
      border-bottom: 2px solid #059669;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .stat-badge {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      text-align: center;
      min-width: 110px;
    }
    .stat-badge .num {
      font-size: 16px;
      font-weight: 800;
      font-family: monospace;
    }
    .stat-badge .lbl {
      font-size: 10px;
      color: #64748b;
      font-weight: 700;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
      font-size: 11px;
    }
    table.data-table th {
      background: #0f172a;
      color: white;
      border: 1px solid #334155;
      padding: 7px 6px;
      font-weight: 800;
      font-size: 11px;
    }
    @media print {
      body { background: white !important; }
      .toolbar { display: none !important; }
      .page-container {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        box-shadow: none !important;
        border-radius: 0 !important;
      }
      @page {
        size: A4 landscape;
        margin: 10mm 10mm 10mm 10mm;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span style="display:inline-flex;align-items:center;gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg> حفظ التقرير</span>
    <button type="button" id="btn-do-print">طباعة / حفظ كـ PDF</button>
    <button type="button" id="btn-do-close" style="background:transparent;color:white;border:1px solid rgba(255,255,255,0.4);padding:6px 14px;">إغلاق</button>
  </div>

  ${inspectPages.map((pageRows, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === inspectPages.length - 1;
    const pageNum = pageIdx + 1;
    const totalInspectPages = inspectPages.length;
    return `
  <div class="page-container" style="${!isLast ? 'page-break-after:always;break-after:page;' : ''}">
    <table class="header-table">
      <tr>
        <td style="width:36%;vertical-align:middle;text-align:right;">
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="${window.UOK_LOGO || 'logo.png'}" style="width:56px;height:56px;object-fit:contain;border-radius:50%;border:1px solid #cbd5e1;padding:2px;background:#ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.08);" alt="شعار الكلية">
            <div>
              <div style="font-size:13px;font-weight:800;color:#0f172a;">جامعة الكوفة</div>
              <div style="font-size:12px;font-weight:700;color:#059669;">${escapeHtml(appState.college ? appState.college.name : 'جامعة الكوفة')}</div>
              <div style="font-size:11px;color:#475569;">لجنة تدقيق رصانة البحوث </div>
            </div>
          </div>
        </td>
        <td style="width:34%;text-align:center;vertical-align:middle;">
          <h1 style="font-size:16px;font-weight:900;color:#0f172a;margin-bottom:0;">نتائج الفحص</h1>
          ${totalInspectPages > 1 ? `<div style="font-size:10px;color:#64748b;margin-top:2px;">صفحة ${pageNum} من ${totalInspectPages}</div>` : ''}
        </td>
        <td style="width:33%;vertical-align:middle;text-align:left;">
          <div style="font-size:11px;color:#64748b;">رقم المحضر: <strong style="color:#0369a1;font-family:monospace;font-size:12px;">${escapeHtml(report.reportId)}</strong></div>
          <div style="font-size:11px;color:#64748b;">القسم: <strong style="color:#0f172a;">${escapeHtml(report.department || '-')}</strong></div>
          <div style="font-size:10px;color:#94a3b8;margin-top:2px;">تاريخ الفحص: ${escapeHtml(timestampStr)}</div>
        </td>
      </tr>
    </table>

    ${isFirst ? `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
      <div class="stat-badge" style="background:#f8fafc;">
        <div class="num" style="color:#0f172a;">${total}</div>
        <div class="lbl">إجمالي البحوث / المؤتمرات </div>
      </div>
      <div class="stat-badge" style="background:#ecfdf5;border-color:#a7f3d0;">
        <div class="num" style="color:#065f46;">${localCount}</div>
        <div class="lbl">مجلات محلية </div>
      </div>
      <div class="stat-badge" style="background:#f0fdfa;border-color:#99f6e4;">
        <div class="num" style="color:#0f766e;">${arabCount}</div>
        <div class="lbl">مجلات عربية</div>
      </div>
      <div class="stat-badge" style="background:#f0f9ff;border-color:#bae6fd;">
        <div class="num" style="color:#0369a1;">${intlCount}</div>
        <div class="lbl">مجلات عالمية</div>
      </div>
      <div class="stat-badge" style="background:${predatoryCount > 0 ? '#fef2f2' : '#f8fafc'};border-color:${predatoryCount > 0 ? '#fca5a5' : '#cbd5e1'};">
        <div class="num" style="color:${predatoryCount > 0 ? '#dc2626' : '#16a34a'};">${predatoryCount}</div>
        <div class="lbl">مجلات / دور نشر مرفوضة</div>
      </div>
    </div>
    ` : ''}

    <table class="data-table">
      <thead>
        <tr>
          <th style="width:4%;">ت</th>
          <th style="width:28%;">عنوان البحث والباحث</th>
          <th style="width:18%;">اسم المجلة والصنف</th>
          <th style="width:11%;">دار النشر</th>
          <th style="width:14%;">تصنيف سكوباس</th>
          <th style="width:12%;">نتيجة التدقيق</th>
          <th style="width:13%;">الملاحظات</th>
        </tr>
      </thead>
      <tbody>
        ${pageRows.join('')}
      </tbody>
    </table>

    ${isLast ? signaturesHtml : ''}

    <div style="margin-top:20px;padding-top:8px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;font-size:9.5px;color:#94a3b8;">
      <span>نظام تدقيق رصانة البحوث — ${escapeHtml(appState.college ? appState.college.name : 'جامعة الكوفة')} / جامعة الكوفة</span>
      <span>رقم المحضر: ${escapeHtml(report.reportId)}</span>
    </div>
  </div>`;
  }).join('')}
</body>
</html>`;

      const printWindow = window.open('', '_blank', 'width=1150,height=800');
      if (!printWindow) {
        Swal.fire({
          icon: 'warning',
          title: 'يرجى السماح بعرض النوافذ المنبثقة',
          text: 'يرجى السماح بالنوافذ المنبثقة  في المتصفح لتتمكن من  طباعة التقرير .',
          confirmButtonText: 'حسناً',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      printWindow.document.open();
      printWindow.document.write(printWindowHtml);
      printWindow.document.close();
      const btnInspectPrint = printWindow.document.getElementById('btn-do-print');
      if (btnInspectPrint) btnInspectPrint.addEventListener('click', () => printWindow.print());
      const btnInspectClose = printWindow.document.getElementById('btn-do-close');
      if (btnInspectClose) btnInspectClose.addEventListener('click', () => printWindow.close());
      if (printWindow.focus) printWindow.focus();
      } finally {
        setTimeout(() => hideMiniLoader(), 180);
      }
    }

    function openSettingsModal() {
      document.getElementById("setting-script-url").value = appState.scriptUrl;
      document.getElementById("modal-settings").classList.remove("hidden");
    }

    function closeSettingsModal() {
      document.getElementById("modal-settings").classList.add("hidden");
    }

    function saveSettings() {
      const url = document.getElementById("setting-script-url").value.trim();
      const allowedUrl = "https://uok-research-integrity-api.uok-physplan.workers.dev";
      if (url !== allowedUrl) {
        Swal.fire({
          icon: 'error',
          title: 'اجراء غير مصرح به',
          text: '    server security warning!! .',
          confirmButtonText: 'حسناً'
        });
        return;
      }
      appState.scriptUrl = url;
      localStorage.setItem('uok_script_url', url);
      closeSettingsModal();
      Swal.fire({
        toast: true,
        position: 'top-start',
        icon: 'success',
        title: 'تم حفظ  الإعدادات بنجاح',
        showConfirmButton: false,
        timer: 1500
      });
    }
    const PREDATORY_SHEETS_SOURCES = [
      {
        id: '1Qa1lAlSbl7iiKddYINNsDB4wxI7uUA4IVseeLnCc5U4',
        name: 'The Predatory Journals List 2025',
        url: 'https://www.predatoryjournals.org/the-list/journals'
      },
      {
        id: '1BHM4aJljhbOAzSpkX1kXDUEvy6vxREZu5WJaDH6M1Vk',
        name: 'The Predatory Publishers List 2025',
        url: 'https://www.predatoryjournals.org/the-list/publishers'
      }
    ];

    function parseCsvLine(line) {
      const cols = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          cols.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      cols.push(cur);
      return cols;
    }

    async function fetchFromGoogleSheets() {
      const allEntries = [];
      const seen = new Set();
      const scanned = [];

      for (const src of PREDATORY_SHEETS_SOURCES) {
        try {
          const csvUrl = `https://docs.google.com/spreadsheets/d/${src.id}/export?format=csv`;
          const res = await fetch(csvUrl);
          if (!res.ok) continue;
          const text = await res.text();
          const lines = text.split(/\r?\n/);
          scanned.push(src.name);

          for (const line of lines) {
            if (!line.trim()) continue;
            const parts = parseCsvLine(line);
            let rawName = (parts[1] || parts[0] || '').trim();
            if (/^\d+$/.test(rawName) && parts.length > 1) {
              rawName = (parts[1] || '').trim();
            }
            if (rawName.length >= 3 && !/^\d+$/.test(rawName)) {
              const key = rawName.toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                allEntries.push({
                  name: rawName,
                  sourceName: src.name,
                  url: src.url,
                  notes: '    '
                });
              }
            }
          }
        } catch (e) {
          console.warn('fetchFromGoogleSheets: failed for', src.name, e.message);
        }
      }

      return { entries: allEntries, scanned };
    }

    async function fetchCatalogUpdates(silent = true) {
      try {
        const sheetsResult = await fetchFromGoogleSheets();
        let allEntries = sheetsResult.entries;
        const scannedSheets = sheetsResult.scanned;

        if (appState.scriptUrl) {
          try {
            const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
              method: 'POST',
              body: JSON.stringify({ action: 'get_catalog_updates' })
            });
            const data = await res.json();
            const appsEntries = (data && (data.entries || data.updates)) ? (data.entries || data.updates) : [];
            const existingKeys = new Set(allEntries.map(e => (e.name || '').toLowerCase()));
            for (const e of appsEntries) {
              const k = (e.name || '').toLowerCase();
              if (k.length >= 3 && !existingKeys.has(k)) {
                existingKeys.add(k);
                allEntries.push(e);
              }
            }
            if (data && data.scannedSheets) {
              scannedSheets.push(...data.scannedSheets.filter(s => !scannedSheets.includes(s)));
            }
          } catch (appsErr) {
            console.warn('Apps Script fetch failed (non-critical):', appsErr.message);
          }
        }

        if (allEntries.length > 0) {
          localStorage.removeItem('uok_custom_predatory');
          localStorage.setItem('uok_custom_predatory_v2', JSON.stringify(allEntries));
          window.CUSTOM_PREDATORY_ENTRIES = allEntries;

          if (!silent) {
            const sheetsInfo = scannedSheets.length > 0 ? ` من: ${scannedSheets.join('، ')}` : '';
            Swal.fire({
              toast: true,
              position: 'top-start',
              icon: 'success',
              title: `تم تحميل ${allEntries.length} إدخال محدّث${sheetsInfo}`,
              showConfirmButton: false,
              timer: 3500
            });
            if (currentInspectedReport) {
              renderInspectionResults(currentInspectedReport);
            }
          }
        } else if (!silent) {
          Swal.fire({
            toast: true,
            position: 'top-start',
            icon: 'info',
            title: 'لا توجد تحديثات جديدة حالياً',
            showConfirmButton: false,
            timer: 2500
          });
        }
      } catch (err) {
        if (!silent) {
          Swal.fire({
            toast: true,
            position: 'top-start',
            icon: 'error',
            title: 'تعذّر اتمام  التحديثات ',
            showConfirmButton: false,
            timer: 3000
          });
          console.warn('fetchCatalogUpdates error:', err);
        }
      }
    }

    
    async function manualSyncCatalogs() {
      if (!appState.scriptUrl) {
        Swal.fire({
          icon: 'warning',
          title: '',
          html: `<p style="direction:rtl;font-size:13px;line-height:1.7"><br><small style="color:#64748b">  .</small></p>`,
          confirmButtonText: 'تم',
          confirmButtonColor: '#0f172a'
        });
        return;
      }

      const syncMsg = document.getElementById('sync-status-msg');
      if (syncMsg) {
        syncMsg.textContent = ' جاري التحديث...';
        syncMsg.classList.remove('hidden');
      }

      const syncBtn = document.getElementById('btn-sync-catalogs');
      if (syncBtn) {
        syncBtn.disabled = true;
        syncBtn.innerHTML = `<i class="fa-solid fa-rotate fa-spin"></i><span>جاري التحديث...</span>`;
      }

      try {
        const syncRes = await fetch(appState.scriptUrl, {
          credentials: 'include',
          method: 'POST',
          body: JSON.stringify({ action: 'sync_catalogs_now' })
        });
        const syncData = await syncRes.json();

        await fetchCatalogUpdates(true);

        const added = (syncData && syncData.added) ? syncData.added : 0;
        const msg = added > 0
          ? `  تمت تحديث البيانات  بنجاح: تم إضافة ${added} مجلة  جديدة إلى قوائم المجلات المرفوضة.`
          : `   تم تحديث قاعدة بيانات الوزارة   — لا توجد إضافات جديدة.`;
        if (syncMsg) {
          syncMsg.textContent = msg;
        }

        Swal.fire({
          toast: true,
          position: 'top-start',
          icon: 'success',
          title: msg,
          showConfirmButton: false,
          timer: 4000
        });

        if (currentInspectedReport) {
          renderInspectionResults(currentInspectedReport);
        }

      } catch (err) {
        const errMsg = 'ـ  can connect to server service !.';
        if (syncMsg) syncMsg.textContent = errMsg;
        Swal.fire({
          toast: true,
          position: 'top-start',
          icon: 'error',
          title: errMsg,
          showConfirmButton: false,
          timer: 4000
        });
        console.warn('manualSyncCatalogs error:', err);
      } finally {
        if (syncBtn) {
          syncBtn.disabled = false;
          syncBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4 shrink-0"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg><span>تم التحديث</span>`;
        }
      }
    }

 
    function loadLocalCatalogCache() {
      try {
        localStorage.removeItem('uok_custom_predatory');
        const cached = localStorage.getItem('uok_custom_predatory_v2');
        if (cached) {
          const entries = JSON.parse(cached);
          if (Array.isArray(entries) && entries.length > 0) {
            window.CUSTOM_PREDATORY_ENTRIES = entries;
          }
        }
      } catch (e) {
        console.warn('loadLocalCatalogCache:', e);
      }
    }

    
    function formatPublishDate(raw) {
      if (!raw) return '-';
      const str = String(raw).trim();
      if (!str || str === 'null' || str === 'undefined') return '-';

      if (str.includes('T') || str.includes('Z') || str.includes('GMT') || str.includes(':')) {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
          const adj = new Date(d.getTime() + (d.getUTCHours() >= 18 ? 6 * 3600 * 1000 : 0));
          const y = adj.getFullYear();
          const m = String(adj.getMonth() + 1).padStart(2, '0');
          return `${y}-${m}`;
        }
      }

      if (/^\d{4}-\d{2}$/.test(str)) {
        return str;
      }

      if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.substring(0, 7);
      }

      return str.replace(/T.*$/, '').trim();
    }

    function escapeHtml(text) {
      if (text === null || text === undefined) return '';
      return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    function sanitizeId(id) {
      if (!id) return '';
      return String(id).replace(/[^A-Za-z0-9\-_]/g, '');
    }

    function sanitizeUrl(url) {
      if (!url) return '#';
      const trimmed = String(url).trim();
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      return '#';
    }

    function renderCollegeDepartments(departments) {
      const grid = document.getElementById('dept-selection-grid');
      if (!grid) return;
      const list = Array.isArray(departments) && departments.length > 0 ? departments : ['القسم العام'];
      const themes = [
        { border: 'hover:border-primary-600', bg: 'bg-primary-50 text-primary-700 peer-checked:bg-primary-800', text: 'peer-checked:text-primary-800', check: 'text-primary-800' }
      ];

      grid.innerHTML = list.map((dept, idx) => {
        const t = themes[idx % themes.length];
        const safeDept = escapeHtml(dept);
        const checkedAttr = idx === 0 ? 'checked' : '';
        return `
          <label class="relative flex flex-col p-5 rounded-2xl border-2 border-slate-200 ${t.border} bg-white cursor-pointer transition-all duration-200 shadow-sm hover:shadow-md group">
            <input type="radio" name="dept_selection" value="${safeDept}" class="peer sr-only" ${checkedAttr}>
            <div class="w-12 h-12 rounded-xl ${t.bg} flex items-center justify-center mb-3 group-hover:scale-110 transition peer-checked:text-white">
              <i class="fa-solid fa-layer-group text-xl"></i>
            </div>
            <span class="font-bold text-slate-800 text-base mb-1 ${t.text}">${safeDept}</span>
            <span class="text-xs text-slate-500">${escapeHtml(appState.college ? appState.college.name : '')}</span>
            <div class="absolute top-4 left-4 hidden peer-checked:block ${t.check}">
              <i class="fa-solid fa-circle-check text-xl"></i>
            </div>
          </label>
        `;
      }).join('');

      appState.selectedDepartment = list[0];
      updateDeptView();
    }

    function applyCollegeContext(college) {
      if (!college) return;
      appState.college = college;
      document.title = `تدقيق رصانة البحوث | ${college.name} - جامعة الكوفة`;
      const headerSub = document.getElementById('header-college-subtitle');
      if (headerSub) headerSub.textContent = `جامعة الكوفة - ${college.name} | لجنة التقييم`;
      const formFooter = document.getElementById('form-college-footer');
      if (formFooter) formFooter.textContent = `الشؤون العلمية / ${college.name}`;
      const checkerFooter = document.getElementById('checker-college-footer');
      if (checkerFooter) checkerFooter.textContent = `${college.name} - جامعة الكوفة`;

      renderCollegeDepartments(college.departments);
      renderReportsDeptFilter(college.departments);
      updateNavReportsBadge();
    }

    function renderReportsDeptFilter(departments) {
      const sel = document.getElementById('reports-dept-filter');
      if (!sel) return;
      const list = Array.isArray(departments) ? departments : [];
      sel.innerHTML = `<option value="ALL">جميع الأقسام</option>` +
        list.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
      sel.value = 'ALL';
    }

    function forceLogoutToLogin(message) {
      sessionStorage.removeItem('uok_session_token');
      sessionStorage.removeItem('uok_college_info');
      appState.sessionToken = "";
      appState.college = null;
      appState.selectedDepartment = "";
      appState.researchList = [];
      appState.committeeMembers = [];
      appState.archiveData = [];
      appState.currentReportId = "";
      appState.isEditingReport = false;
      appState.editingReportId = null;

      if (typeof renderTable === 'function') renderTable();
      if (typeof renderCommitteeMembers === 'function') renderCommitteeMembers();
      if (typeof hideEditingBanner === 'function') hideEditingBanner();
      renderReportsDeptFilter([]);

      document.title = "نظام تدقيق رصانة البحوث | جامعة الكوفة";
      const headerSub = document.getElementById('header-college-subtitle');
      if (headerSub) headerSub.textContent = "جامعة الكوفة | لجنة التقييم";

      const stepForm = document.getElementById('step-main-form');
      const stepDept = document.getElementById('step-select-department');
      const stepChecker = document.getElementById('view-research-checker');
      if (stepForm) stepForm.classList.add('hidden');
      if (stepChecker) stepChecker.classList.add('hidden');
      if (stepDept) stepDept.classList.remove('hidden');

      const loginScreen = document.getElementById('view-login-screen');
      if (loginScreen) {
        loginScreen.classList.remove('hidden');
        const passInput = document.getElementById('input-system-password');
        if (passInput) {
          passInput.value = '';
          setTimeout(() => passInput.focus(), 150);
        }
      }
      if (message) {
        Swal.fire({ icon: 'warning', title: 'تنبيه ', text: message, confirmButtonText: 'حسناً' });
      }
    }
  
    // =====================================================================
    // =====================================================================
    async function checkPortalAuth() {
      sessionStorage.removeItem('uok_session_token');
      const collegeRaw = sessionStorage.getItem('uok_college_info');
      const loginScreen = document.getElementById('view-login-screen');

      if (appState.scriptUrl) {
        try {
          let cachedCollege = null;
          if (collegeRaw) {
            try { cachedCollege = JSON.parse(collegeRaw); } catch (_) {}
          }
          const res = await fetch(appState.scriptUrl, {
            credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'validate_session', collegeId: cachedCollege ? cachedCollege.id : '' })
          });
          const data = await res.json();
          if (data && data.ok && data.college) {
            appState.sessionToken = 'cookie';
            sessionStorage.setItem('uok_college_info', JSON.stringify(data.college));
            applyCollegeContext(data.college);
            if (loginScreen) loginScreen.classList.add('hidden');
            fetchReportsFromServerQuietly();
            return;
          }
          if (cachedCollege) {
            forceLogoutToLogin('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً.');
            return;
          }
        } catch (e) {
          console.warn("Session restore error:", e);
        }
      }

      if (loginScreen) {
        loginScreen.classList.remove('hidden');
        const passInput = document.getElementById('input-system-password');
        if (passInput) setTimeout(() => passInput.focus(), 200);
      }
    }

    async function handleSystemLogin() {
      const passInput = document.getElementById('input-system-password');
      const errEl = document.getElementById('login-error-msg');
      const errText = document.getElementById('login-error-text');
      const loginBtn = document.getElementById('btn-system-login');
      if (!passInput) return;

      const entered = passInput.value.trim().toUpperCase();
      if (!entered || !/^[A-Z0-9]{4,20}$/.test(entered)) {
        if (errText) errText.textContent = 'يرجى إدخال معلومات تسجيل الدخول  بشكل صحيح ';
        if (errEl) errEl.classList.remove('hidden');
        return;
      }

      if (!appState.scriptUrl) {
        if (errText) errText.textContent = 'server down url error call the owner .';
        if (errEl) errEl.classList.remove('hidden');
        return;
      }

      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-base"></i><span>...</span>';
      }

      try {
        const res = await fetch(appState.scriptUrl, {
          credentials: 'include',
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'login',
            code: entered,
            useCookieOnly: true
          })
        });
        const data = await res.json();

        if (data && data.ok && (data.cookieAuth || data.token) && data.college) {
          appState.sessionToken = 'cookie';
          sessionStorage.removeItem('uok_session_token');
          sessionStorage.setItem('uok_college_info', JSON.stringify(data.college));
          applyCollegeContext(data.college);

          if (errEl) errEl.classList.add('hidden');
          const loginScreen = document.getElementById('view-login-screen');
          if (loginScreen) {
            loginScreen.classList.add('opacity-0');
            setTimeout(() => {
              loginScreen.classList.add('hidden');
              loginScreen.classList.remove('opacity-0');
            }, 250);
          }

          fetchReportsFromServerQuietly();

          Swal.fire({
            toast: true,
            position: 'top-start',
            icon: 'success',
            title: `مرحباً بكم   ${data.college.name}`,
            showConfirmButton: false,
            timer: 2500
          });
        } else {
          if (errText) errText.textContent = (data && data.error) ? data.error : 'رمز الدخول غير صحيح! يرجى المحاولة مرة أخرى.';
          if (errEl) errEl.classList.remove('hidden');
          passInput.classList.add('border-rose-500', 'ring-2', 'ring-rose-500/30');
          setTimeout(() => {
            passInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-500/30');
          }, 1500);
          passInput.select();
        }
      } catch (e) {
        if (errText) errText.textContent = 'تعذر الاتصال ، يرجى التحقق من الإنترنت    .';
        if (errEl) errEl.classList.remove('hidden');
      } finally {
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket text-base"></i><span>تسجيل الدخول</span>';
        }
      }
    }

    function handleSystemLogout() {
      Swal.fire({
        title: 'تسجيل الخروج',
        text: '',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'نعم، ',
        cancelButtonText: 'إلغاء',
        confirmButtonColor: '#dc2626',
        cancelButtonColor: '#64748b'
      }).then((result) => {
        if (result.isConfirmed) {
          const archiveKey = getCollegeArchiveKey();
          if (archiveKey) localStorage.removeItem(archiveKey);
          if (appState.scriptUrl && appState.sessionToken) {
            fetch(appState.scriptUrl, {
          credentials: 'include',
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action: 'logout', token: appState.sessionToken })
            }).catch(() => {});
          }
          forceLogoutToLogin();
        }
      });
    }

    function toggleLoginPasswordVisibility() {
      const passInput = document.getElementById('input-system-password');
      const eyeIcon = document.getElementById('icon-login-eye');
      if (!passInput || !eyeIcon) return;
      if (passInput.type === 'password') {
        passInput.type = 'text';
        eyeIcon.classList.remove('fa-eye');
        eyeIcon.classList.add('fa-eye-slash');
      } else {
        passInput.type = 'password';
        eyeIcon.classList.remove('fa-eye-slash');
        eyeIcon.classList.add('fa-eye');
      }
    }

    const ABOUT_YOUTUBE_URL = "https://youtu.be/Q0gs_RV9P70";

    function extractYoutubeVideoId(url) {
      if (!url) return "";
      const s = String(url).trim();
      const match = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      return match ? match[1] : "";
    }

    function initAboutYoutubeBox() {
      const iframe = document.getElementById('ssc-youtube-iframe');
      const placeholder = document.getElementById('ssc-youtube-placeholder');
      const linkWrap = document.getElementById('ssc-youtube-link-wrap');
      const linkEl = document.getElementById('ssc-youtube-link');
      const videoId = extractYoutubeVideoId(ABOUT_YOUTUBE_URL);

      if (videoId && iframe) {
        iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
        iframe.classList.remove('hidden');
        if (placeholder) placeholder.classList.add('hidden');
        if (linkEl && linkWrap) {
          linkEl.href = sanitizeUrl(ABOUT_YOUTUBE_URL);
          linkWrap.classList.remove('hidden');
        }
      } else {
        if (iframe) {
          iframe.src = "";
          iframe.classList.add('hidden');
        }
        if (placeholder) placeholder.classList.remove('hidden');
        if (linkWrap) linkWrap.classList.add('hidden');
      }
    }

    function openAboutModal() {
      const modal = document.getElementById('modal-about-system');
      const logoEl = document.getElementById('ssc-about-logo');
      if (logoEl && window.UOK_LOGO) {
        logoEl.src = window.UOK_LOGO;
      }
      initAboutYoutubeBox();
      switchAboutPage(1);
      if (modal) modal.classList.remove('hidden');
    }

    function closeAboutModal() {
      const modal = document.getElementById('modal-about-system');
      const iframe = document.getElementById('ssc-youtube-iframe');
      if (iframe) iframe.src = "";
      if (modal) modal.classList.add('hidden');
    }

    function switchAboutPage(pageNum) {
      const p1 = document.getElementById('ssc-page-1');
      const p2 = document.getElementById('ssc-page-2');
      const p3 = document.getElementById('ssc-page-3');
      if (!p1 || !p2 || !p3) return;
      p1.classList.toggle('hidden', pageNum !== 1);
      p2.classList.toggle('hidden', pageNum !== 2);
      p3.classList.toggle('hidden', pageNum !== 3);
    }


// =====================================================================
// Strict CSP Event Binding (replaces all inline HTML event handlers)
// =====================================================================
(function bindStrictCspEvents() {
  const actions = {
    handleSystemLogin,
    toggleLoginPasswordVisibility,
    goToHomeView,
    openReportsModal,
    openArchiveModal,
    openResearchCheckerModal,
    openAboutModal,
    handleSystemLogout,
    proceedToForm,
    backToDeptSelection,
    cancelEditingReport,
    addResearchItem,
    toggleIasjDropdown,
    cancelItemEdit,
    resetFormInputs,
    addCommitteeMember,
    handleExportPdfOnly,
    manualSyncCatalogs,
    printInspectionReport,
    closeResearchCheckerModal,
    executeReportInspection,
    inspectCurrentActiveTable,
    copyReportId,
    downloadCurrentPDF,
    downloadCurrentInspectionPDF,
    closeSuccessModal,
    closeReportsModal,
    filterReportsModalList,
    syncAndRefreshReportsModal,
    closeArchiveModal,
    verifyArchivePassword,
    filterArchiveRecords,
    fetchArchiveData,
    closeSettingsModal,
    saveSettings,
    closeAboutModal,
    switchAboutPage
  };

  function initBindings() {
    document.querySelectorAll('[data-click]').forEach((el) => {
      el.addEventListener('click', () => {
        const fn = actions[el.dataset.click];
        if (typeof fn !== 'function') return;
        if (el.dataset.arg !== undefined) {
          const num = Number(el.dataset.arg);
          fn(Number.isNaN(num) ? el.dataset.arg : num);
        } else {
          fn();
        }
      });
    });

    document.querySelectorAll('[data-backdrop-close]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target === el) {
          const fn = actions[el.dataset.backdropClose];
          if (typeof fn === 'function') fn();
        }
      });
    });

    document.querySelectorAll('form[data-submit]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fn = actions[form.dataset.submit];
        if (typeof fn === 'function') fn();
      });
    });

    document.querySelectorAll('[data-keyup]').forEach((el) => {
      el.addEventListener('keyup', () => {
        const fn = actions[el.dataset.keyup];
        if (typeof fn === 'function') fn();
      });
    });

    document.querySelectorAll('[data-change]').forEach((el) => {
      el.addEventListener('change', () => {
        const fn = actions[el.dataset.change];
        if (typeof fn === 'function') fn();
      });
    });

    document.querySelectorAll('[data-enter]').forEach((el) => {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const fn = actions[el.dataset.enter];
          if (typeof fn === 'function') fn();
        }
      });
    });

    document.querySelectorAll('img[data-reveal-on-load]').forEach((img) => {
      const reveal = () => {
        img.classList.remove('hidden');
        if (img.nextElementSibling) img.nextElementSibling.classList.add('hidden');
      };
      img.addEventListener('load', reveal);
      if (img.complete && img.naturalWidth > 0) reveal();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBindings);
  } else {
    initBindings();
  }
})();
