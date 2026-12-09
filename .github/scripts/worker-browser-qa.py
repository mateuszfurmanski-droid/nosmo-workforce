from pathlib import Path
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait


BASE_URL = "http://127.0.0.1:4173/"
ARTIFACTS = Path("artifacts/worker-browser-qa")
ARTIFACTS.mkdir(parents=True, exist_ok=True)

options = Options()
options.add_argument("--headless=new")
options.add_argument("--no-sandbox")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--disable-background-networking")
options.add_argument("--disable-component-update")
options.add_argument("--disable-default-apps")
options.add_argument("--host-resolver-rules=MAP * 0.0.0.0, EXCLUDE 127.0.0.1")

driver = webdriver.Chrome(options=options)
wait = WebDriverWait(driver, 20)


def settled():
    wait.until(lambda browser: browser.execute_script("return document.readyState") == "complete")
    wait.until(lambda browser: len(browser.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")) == 5)
    time.sleep(0.4)


try:
    driver.set_window_size(390, 844)
    driver.get(BASE_URL)
    settled()
    profile_title = (By.CSS_SELECTOR, ".profile-top h2")
    assert driver.find_element(*profile_title).text == "NOSMO Worker"
    wait.until(lambda browser: browser.execute_script("return localStorage.getItem('mateusz-job-hub')") == "[]")

    driver.find_element(By.CSS_SELECTOR, ".profile-actions button").click()
    edit = driver.find_element(By.CSS_SELECTOR, ".backdrop form")
    for field in ("name", "email", "applicationEmail", "travel"):
        assert edit.find_element(By.NAME, field).get_attribute("value") == "", field
    edit.find_element(By.NAME, "name").send_keys("QA Worker")
    edit.find_element(By.NAME, "email").send_keys("qa.worker@example.invalid")
    edit.find_element(By.CSS_SELECTOR, "button[type=submit]").click()
    wait.until(lambda browser: browser.find_element(*profile_title).text == "QA Worker")

    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[2].click()
    driver.find_element(By.CSS_SELECTOR, ".jobs-add-button").click()
    job = driver.find_element(By.CSS_SELECTOR, ".backdrop form")
    job.find_element(By.NAME, "company").send_keys("QA Leeds Joinery")
    job.find_element(By.NAME, "role").send_keys("Site joiner")
    job.find_element(By.CSS_SELECTOR, "button[type=submit]").click()
    wait.until(lambda browser: browser.execute_script(
        "return JSON.parse(localStorage.getItem('mateusz-job-hub')).some(job => job.company === 'QA Leeds Joinery')"
    ))

    # Existing records must survive even if the old seed/version metadata is absent.
    driver.execute_script("localStorage.removeItem('mateusz-jobs-seed-version'); localStorage.removeItem('mateusz-location-version');")
    driver.refresh()
    settled()
    wait.until(lambda browser: browser.find_element(*profile_title).text == "QA Worker")
    wait.until(lambda browser: browser.execute_script(
        "return JSON.parse(localStorage.getItem('mateusz-job-hub')).some(job => job.company === 'QA Leeds Joinery')"
    ))
    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[2].click()
    wait.until(lambda browser: "QA Leeds Joinery" in browser.find_element(By.TAG_NAME, "body").text)
    driver.get("about:blank")
    driver.execute_cdp_cmd("Storage.clearDataForOrigin", {"origin": BASE_URL.rstrip("/"), "storageTypes": "all"})

    for width, height in [(320, 720), (390, 844), (673, 841), (844, 390)]:
        driver.set_window_size(width, height)
        driver.get(BASE_URL)
        settled()

        assert driver.title == "NOSMO Work · Ask Nexus", driver.title
        labels = [element.text.strip() for element in driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")]
        assert labels == ["Worker Card", "Documents", "Jobs", "Apps", "Settings"], labels
        assert "NOSMO Work" in driver.find_element(By.TAG_NAME, "body").text
        assert len(driver.find_elements(By.CSS_SELECTOR, ".availability-led-trigger")) == 1
        assert not driver.find_elements(By.CSS_SELECTOR, ".nec-launcher, .nec-overlay")
        assert "Person Card Freeware" not in driver.page_source
        assert "Emergency Core" not in driver.page_source

        overflow = driver.execute_script(
            "return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth"
        )
        assert overflow <= 1, (width, height, overflow)
        driver.save_screenshot(str(ARTIFACTS / f"worker-{width}x{height}.png"))

    driver.set_window_size(390, 844)
    driver.get(BASE_URL)
    settled()
    driver.set_window_size(673, 841)
    wait.until(lambda browser: browser.execute_script("return innerWidth") >= 650)
    time.sleep(0.4)
    fold_metrics = driver.execute_script(
        "const r=document.querySelector('.work').getBoundingClientRect();"
        "return {x:r.x,width:r.width,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth}"
    )
    assert fold_metrics["x"] <= 1, fold_metrics
    assert fold_metrics["width"] >= 649, fold_metrics
    assert fold_metrics["overflow"] <= 1, fold_metrics
    assert len(driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")) == 5
    driver.save_screenshot(str(ARTIFACTS / "worker-live-fold-transition.png"))

    driver.set_window_size(390, 844)
    driver.get(BASE_URL)
    settled()

    ask_nexus = driver.find_element(By.CSS_SELECTOR, '[aria-label="Open Ask Nexus"]')
    ask_nexus.click()
    wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, '[aria-label="Close Ask Nexus"]'))
    query = driver.find_element(By.CSS_SELECTOR, ".nexus-search-window .unified-search-box input")
    assert query.is_enabled()

    driver.find_element(By.CSS_SELECTOR, '[aria-label="Close Ask Nexus"]').click()
    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[0].click()
    wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, ".availability-led-trigger"))
    driver.find_element(By.CSS_SELECTOR, ".availability-led-trigger").click()
    status_labels = [
        element.text.splitlines()[0].strip()
        for element in driver.find_elements(By.CSS_SELECTOR, ".availability-menu-popover b")
    ]
    assert status_labels == ["Available", "Busy", "Ready on date"], status_labels
    driver.find_elements(By.CSS_SELECTOR, '.availability-menu-popover [role="menuitemradio"]')[1].click()
    time.sleep(0.4)
    driver.refresh()
    settled()
    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[0].click()
    wait.until(lambda browser: "Busy" in browser.find_element(By.CSS_SELECTOR, ".availability-led-trigger").text)

    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[3].click()
    wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, ".nexus-command-head h1"))
    modules = driver.find_elements(By.CSS_SELECTOR, '[aria-label="Work tools"] .nexus-command-module')
    assert len(modules) == 8, [module.text for module in modules]
    module_labels = [module.text.strip() for module in modules]
    assert module_labels[2:5] == ["Work Camera", "Site Safety", "Site Diary"], module_labels
    assert module_labels[-2:] == ["Easy Work Mode", "Snag List"], module_labels

    def open_tool(name, selector):
        driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[3].click()
        wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, ".nexus-command-head h1"))
        button = next(b for b in driver.find_elements(By.CSS_SELECTOR, '[aria-label="Work tools"] .nexus-command-module') if name in b.text)
        driver.execute_script("arguments[0].click()", button)
        return wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, selector))

    gallery_selector = '[aria-label="Site photo evidence"]'
    driver.find_element(By.CSS_SELECTOR, '[aria-label="Open Work Camera"]').click()
    gallery = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, gallery_selector))
    fixture = ARTIFACTS / "test-site-evidence.png"
    import base64
    fixture.write_bytes(base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII="))
    driver.execute_script("arguments[0].open=true", gallery.find_element(By.CSS_SELECTOR, ".site-photo-details"))
    gallery.find_element(By.CSS_SELECTOR, '[aria-label="Site / project"]').send_keys("QA Site A")
    gallery.find_element(By.CSS_SELECTOR, '[aria-label="Object / location"]').send_keys("Door D-017")
    from selenium.webdriver.support.ui import Select
    Select(gallery.find_elements(By.CSS_SELECTOR, "select")[0]).select_by_value("before")
    gallery.find_element(By.CSS_SELECTOR, "textarea").send_keys("QA evidence")
    upload = gallery.find_elements(By.CSS_SELECTOR, 'input[type="file"]')[1]
    driver.execute_script("arguments[0].style.display='block'", upload)
    upload.send_keys(str(fixture.resolve()))
    save = gallery.find_element(By.CSS_SELECTOR, ".camera-save")
    wait.until(lambda browser: save.is_enabled())
    driver.execute_script("arguments[0].click()", save)
    wait.until(lambda browser: "Saved on this device." in gallery.text)
    driver.refresh()
    settled()
    easy_mode = open_tool("Easy Work Mode", ".worker-easy-mode")
    easy_camera = easy_mode.find_element(By.XPATH, ".//button[contains(., 'Work Camera')]")
    easy_camera.click()
    gallery = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, gallery_selector))
    wait.until(lambda browser: "Door D-017" in gallery.text)
    assert "QA evidence" in gallery.text
    inspect = gallery.find_element(By.CSS_SELECTOR, 'button[aria-label="Inspect photo: Door D-017"]')
    driver.execute_script("arguments[0].click()", inspect)
    viewer = wait.until(lambda browser: gallery.find_element(By.CSS_SELECTOR, '[aria-label="Photo viewer"]'))
    driver.execute_script("arguments[0].click()", viewer.find_element(By.CSS_SELECTOR, '[aria-label="Zoom in"]'))
    wait.until(lambda browser: viewer.find_element(By.TAG_NAME, "output").text == "150%")
    driver.execute_script("arguments[0].click()", viewer.find_element(By.XPATH, ".//button[.='Close photo']"))
    driver.execute_script("arguments[0].open=true", gallery.find_element(By.CSS_SELECTOR, ".site-photo-details"))
    gallery.find_element(By.CSS_SELECTOR, '[aria-label="Site / project"]').send_keys("QA Site A")
    gallery.find_element(By.CSS_SELECTOR, '[aria-label="Object / location"]').send_keys("Door D-017")
    Select(gallery.find_elements(By.CSS_SELECTOR, "select")[0]).select_by_value("after")
    upload = gallery.find_elements(By.CSS_SELECTOR, 'input[type="file"]')[1]
    driver.execute_script("arguments[0].style.display='block'", upload)
    upload.send_keys(str(fixture.resolve()))
    save = gallery.find_element(By.CSS_SELECTOR, ".camera-save")
    wait.until(lambda browser: save.is_enabled())
    driver.execute_script("arguments[0].click()", save)
    wait.until(lambda browser: "Site gallery (2)" in gallery.text)
    compare = gallery.find_element(By.CSS_SELECTOR, ".site-photo-comparison")
    driver.execute_script("arguments[0].open=true", compare)
    choices = compare.find_elements(By.TAG_NAME, "select")
    Select(choices[0]).select_by_index(1)
    wait.until(lambda browser: len(Select(choices[1]).options) == 2)
    Select(choices[1]).select_by_index(1)
    wait.until(lambda browser: len(compare.find_elements(By.CSS_SELECTOR, 'img[alt="Before work"], img[alt="After work"]')) == 2)
    driver.save_screenshot(str(ARTIFACTS / "worker-before-after.png"))
    article = gallery.find_element(By.TAG_NAME, "article")
    driver.execute_script("arguments[0].click()", article.find_element(By.XPATH, ".//button[.='Annotate photo']"))
    markup = wait.until(lambda browser: article.find_element(By.CSS_SELECTOR, '[aria-label="Photo markup"]'))
    canvas = markup.find_element(By.TAG_NAME, "canvas")
    wait.until(lambda browser: browser.execute_script("return arguments[0].width === 1", canvas))
    # Use synthetic pointer events for the drawing path; physical touch is separately required.
    driver.execute_script("""
      const c=arguments[0], r=c.getBoundingClientRect();
      c.setPointerCapture=()=>{};
      for (const [kind,x,y] of [['pointerdown',.2,.2],['pointermove',.8,.8],['pointerup',.8,.8]]) {
        c.dispatchEvent(new PointerEvent(kind,{bubbles:true,pointerId:1,pointerType:'touch',clientX:r.left+r.width*x,clientY:r.top+r.height*y}));
      }
    """,canvas)
    wait.until(lambda browser: "1 annotation" in markup.text)
    save_mark = markup.find_element(By.XPATH, ".//button[.='Save annotated copy']")
    driver.execute_script("arguments[0].click()",save_mark)
    wait.until(lambda browser: "Annotated copy saved locally" in gallery.text)
    driver.refresh()
    settled()
    gallery = open_tool("Work Camera", gallery_selector)
    wait.until(lambda browser: gallery.find_elements(By.CSS_SELECTOR, 'img[alt="Annotated copy"]'))
    assert gallery.find_elements(By.XPATH, ".//button[.='Download original']")
    assert gallery.find_elements(By.XPATH, ".//button[.='Download annotated copy']")
    driver.find_element(By.CSS_SELECTOR, '[aria-label="Close Work Camera"]').click()

    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[1].click()
    wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, ".documents-page-head"))
    assert "CSCS Skilled Worker" not in driver.find_element(By.CSS_SELECTOR, ".document-register").text
    camera = driver.find_element(By.CSS_SELECTOR, "input[capture=environment]")
    driver.execute_script("arguments[0].hidden=false", camera)
    camera.send_keys(str(fixture.resolve()))
    document_form = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, "form.document-photo-modal"))
    document_name = document_form.find_element(By.CSS_SELECTOR, "input[required]")
    wait.until(lambda browser: browser.execute_script(
        'return document.querySelector(".document-scan-preview img")?.naturalWidth > 0'
    ))
    save_document = document_form.find_element(By.CSS_SELECTOR, 'button[type="submit"]')
    assert not save_document.is_enabled()
    disabled_color = save_document.value_of_css_property("background-color")
    document_name.send_keys(" QA ")
    assert not save_document.is_enabled()
    document_name.clear()
    document_name.send_keys("QAS")
    wait.until(lambda browser: save_document.is_enabled())
    assert save_document.value_of_css_property("background-color") == "rgba(40, 104, 223, 1)"
    assert save_document.value_of_css_property("background-color") != disabled_color
    assert save_document.text == "Save" and save_document.rect["width"] >= 84
    document_name.clear()
    document_name.send_keys("QA CSCS photo")
    Select(document_form.find_element(By.TAG_NAME, "select")).select_by_value("cscs_card")
    driver.execute_script("""
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function(value, key) {
        if (typeof key === 'string' && key.startsWith('nosmo-document-scan:')) {
          IDBObjectStore.prototype.add = add;
          throw new DOMException('Simulated storage fault', 'QuotaExceededError');
        }
        return add.call(this, value, key);
      };
    """)
    save_document.click()
    wait.until(lambda browser: "Your photo is still here" in document_form.find_element(By.CSS_SELECTOR, '[role="alert"]').text)
    assert document_name.get_attribute("value") == "QA CSCS photo"
    assert document_form.find_element(By.CSS_SELECTOR, ".document-scan-preview img").is_displayed()
    assert not driver.find_elements(By.CSS_SELECTOR, ".smart-document-row")
    save_document.click()
    wait.until(lambda browser: "Photographed document saved on this device." in browser.find_element(By.TAG_NAME, "body").text)
    driver.refresh()
    settled()
    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[1].click()
    saved_document = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, ".smart-document-row"))
    assert "QA CSCS photo" in saved_document.text and "SAVED" in saved_document.text, saved_document.text
    assert len(driver.find_elements(By.CSS_SELECTOR, ".smart-document-row")) == 1
    driver.execute_script("arguments[0].click()", saved_document)
    preview = wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, '[aria-label="Photo viewer"]'))
    assert preview.find_element(By.TAG_NAME, "img").get_attribute("alt") == "QA CSCS photo"
    driver.execute_script("arguments[0].click()", preview.find_element(By.XPATH, ".//button[.='Close photo']"))

    snag_list = open_tool("Snag List", gallery_selector)
    driver.execute_script("""
      const responses = ['Level 2, Room 204', 'Door binds at the head', 'Missing fixing on the hinge', 'Repair the header'];
      window.NosmoDictation = {
        onmessage: null,
        postMessage(message) {
          if (message === 'en-GB') {
            setTimeout(() => this.onmessage?.({data: JSON.stringify({text: responses.shift()})}), 20);
          }
        },
      };
    """)
    location = snag_list.find_element(By.CSS_SELECTOR, "input[required]")
    snag_list.find_element(By.CSS_SELECTOR, 'input[list="snag-projects"]').send_keys("QA Refurb")
    snag_list.find_element(By.XPATH, ".//button[.='Dictate location']").click()
    wait.until(lambda browser: location.get_attribute("value") == "Level 2, Room 204")
    for description in ("Door binds at the head", "Missing fixing on the hinge", "Repair the header"):
        if description == "Repair the header":
            location.clear()
            location.send_keys("Ground floor, Lobby")
        capture = snag_list.find_element(By.CSS_SELECTOR, 'input[capture="environment"]')
        driver.execute_script("arguments[0].style.display='block'", capture)
        capture.send_keys(str(fixture.resolve()))
        wait.until(lambda browser: snag_list.find_element(By.TAG_NAME, "textarea").get_attribute("value") == description)
        snag_save = snag_list.find_element(By.CSS_SELECTOR, ".camera-save")
        wait.until(lambda browser: snag_save.is_enabled())
        driver.execute_script("arguments[0].click()", snag_save)
        wait.until(lambda browser: "Snag saved in" in snag_list.text)
        assert location.get_attribute("value") != ""
    driver.refresh()
    settled()
    snag_list = open_tool("Snag List", gallery_selector)
    wait.until(lambda browser: "Snag List (3)" in snag_list.text)
    assert len(snag_list.find_elements(By.CSS_SELECTOR, "table")) == 2
    assert [caption.text for caption in snag_list.find_elements(By.CSS_SELECTOR, "caption")] == [
        "QA Refurb · Ground floor, Lobby", "QA Refurb · Level 2, Room 204"
    ]
    assert [len(table.find_elements(By.CSS_SELECTOR, "tbody tr")) for table in snag_list.find_elements(By.CSS_SELECTOR, "table")] == [1, 2]
    driver.find_element(By.CSS_SELECTOR, '[aria-label="Close Work Camera"]').click()

    safety_selector = '[aria-label="Site Safety draft register"]'
    safety = open_tool("Site Safety", safety_selector)
    fields = safety.find_elements(By.CSS_SELECTOR, "input")
    fields[0].send_keys("QA Site A")
    fields[1].send_keys("QA inspection")
    safety.find_elements(By.CSS_SELECTOR, "textarea")[0].send_keys("QA observation")
    safety.find_elements(By.CSS_SELECTOR, "textarea")[1].send_keys("QA replace bracket")
    safety.find_elements(By.CSS_SELECTOR, "input")[2].send_keys("Supervisor")
    # Set a deterministic past date through the native input setter, triggering React's change.
    due = safety.find_element(By.CSS_SELECTOR, 'input[type="date"]')
    driver.execute_script("""
      const input=arguments[0];
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2020-01-01');
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    """,due)
    save = safety.find_element(By.CSS_SELECTOR, ".camera-save")
    wait.until(lambda browser: save.is_enabled())
    driver.execute_script("arguments[0].click()", save)
    wait.until(lambda browser: "Draft saved locally" in safety.text)
    driver.refresh()
    settled()
    safety = open_tool("Site Safety", safety_selector)
    wait.until(lambda browser: "QA inspection" in safety.text)
    assert "DRAFT" in safety.text
    assert "Overdue: 1" in safety.text
    draft = safety.find_element(By.TAG_NAME, "article")
    driver.execute_script("arguments[0].click()",draft.find_element(By.XPATH,".//button[.='Edit draft']"))
    progress = safety.find_element(By.CSS_SELECTOR,"fieldset select")
    Select(progress).select_by_value("reported-done")
    save = safety.find_element(By.CSS_SELECTOR,".camera-save")
    driver.execute_script("arguments[0].click()",save)
    wait.until(lambda browser: "Describe what was done" in safety.text)
    safety.find_element(By.CSS_SELECTOR,"fieldset textarea").send_keys("QA replacement recorded")
    driver.execute_script("arguments[0].click()",save)
    wait.until(lambda browser: "Reported done (unverified): 1" in safety.text)
    driver.refresh()
    settled()
    safety = open_tool("Site Safety", safety_selector)
    wait.until(lambda browser: "QA replacement recorded" in safety.text)
    assert "DRAFT" in safety.text and "Reported done — not verified" in safety.text
    safety.find_elements(By.CSS_SELECTOR,"input")[0].send_keys("QA Site A")
    safety.find_elements(By.CSS_SELECTOR,"input")[1].send_keys("QA checklist")
    builder = safety.find_element(By.CSS_SELECTOR,'[aria-label="Inspection checklist builder"]')
    driver.execute_script("arguments[0].click()",builder.find_element(By.TAG_NAME,"button"))
    wait.until(lambda browser: len(builder.find_elements(By.TAG_NAME,"select")) == 6)
    Select(builder.find_elements(By.TAG_NAME,"select")[0]).select_by_value("doors")
    Select(builder.find_elements(By.TAG_NAME,"select")[1]).select_by_value("issue")
    append = builder.find_element(By.XPATH,".//button[.='Append checklist to draft notes']")
    driver.execute_script("arguments[0].click()",append)
    wait.until(lambda browser: "Describe each issue" in builder.text)
    builder.find_elements(By.TAG_NAME,"textarea")[0].send_keys("QA frame damage")
    driver.execute_script("arguments[0].click()",append)
    wait.until(lambda browser: "QA frame damage" in safety.find_elements(By.TAG_NAME,"textarea")[0].get_attribute("value"))
    save = safety.find_element(By.CSS_SELECTOR,".camera-save")
    wait.until(lambda browser: save.is_enabled())
    driver.execute_script("arguments[0].click()",save)
    wait.until(lambda browser: "QA checklist" in safety.text)
    driver.refresh()
    settled()
    safety = open_tool("Site Safety", safety_selector)
    wait.until(lambda browser: "QA frame damage" in safety.text)
    assert "INSPECTION CHECKLIST" in safety.text and "Not checked" in safety.text
    cert_summary = safety.find_element(By.XPATH, ".//summary[.='Certificate register (draft metadata)']")
    driver.execute_script("arguments[0].click()", cert_summary)
    cert = wait.until(lambda browser: safety.find_element(By.CSS_SELECTOR, '[aria-label="Certificate draft register"]'))
    cert.find_elements(By.TAG_NAME,"input")[0].send_keys("QA Site A")
    cert.find_elements(By.TAG_NAME,"input")[1].send_keys("QA certificate")
    cert.find_elements(By.TAG_NAME,"input")[2].send_keys("QA-CERT-001")
    expiry = cert.find_elements(By.CSS_SELECTOR,'input[type="date"]')[1]
    driver.execute_script("""
      const input=arguments[0];
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2020-01-01');
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    """,expiry)
    save_cert = cert.find_element(By.XPATH,".//button[.='Save certificate draft']")
    wait.until(lambda browser: save_cert.is_enabled())
    driver.set_network_conditions(offline=True, latency=0, download_throughput=0, upload_throughput=0)
    driver.execute_script("arguments[0].click()",save_cert)
    wait.until(lambda browser: "Certificate draft saved locally" in cert.text)
    assert "Past expiry: 1" in cert.text and "DRAFT — UNVERIFIED" in cert.text
    driver.set_network_conditions(offline=False, latency=0, download_throughput=-1, upload_throughput=-1)
    driver.refresh()
    settled()
    safety = open_tool("Site Safety", safety_selector)
    driver.execute_script("arguments[0].click()",safety.find_element(By.XPATH,".//summary[.='Certificate register (draft metadata)']"))
    cert = wait.until(lambda browser: safety.find_element(By.CSS_SELECTOR,'[aria-label="Certificate draft register"]'))
    wait.until(lambda browser: "QA-CERT-001" in cert.text)
    assert "Past recorded expiry" in cert.text and "DRAFT — UNVERIFIED" in cert.text
    Select(cert.find_elements(By.TAG_NAME,"select")[-1]).select_by_value("due-soon")
    wait.until(lambda browser: not cert.find_elements(By.TAG_NAME,"article"))
    Select(cert.find_elements(By.TAG_NAME,"select")[-1]).select_by_value("expired")
    wait.until(lambda browser: cert.find_elements(By.TAG_NAME,"article"))
    driver.save_screenshot(str(ARTIFACTS/"worker-certificate-drafts.png"))
    driver.find_element(By.CSS_SELECTOR, '[aria-label="Close Site Safety"]').click()

    diary_selector = '[aria-label="Site diary draft register"]'
    diary = open_tool("Site Diary", diary_selector)
    fields = diary.find_elements(By.TAG_NAME,"input")
    fields[0].send_keys("QA Site A")
    fields[1].send_keys("Door D-017")
    fields[3].send_keys("25")
    diary.find_elements(By.TAG_NAME,"textarea")[0].send_keys("QA fitted frame")
    diary.find_elements(By.TAG_NAME,"textarea")[1].send_keys("QA materials")
    save_diary = diary.find_element(By.CSS_SELECTOR,".camera-save")
    driver.execute_script("arguments[0].click()",save_diary)
    wait.until(lambda browser: "between 0 and 24" in diary.text)
    fields[3].clear()
    fields[3].send_keys("7.5")
    driver.set_network_conditions(offline=True, latency=0, download_throughput=0, upload_throughput=0)
    driver.execute_script("arguments[0].click()",save_diary)
    wait.until(lambda browser: "Site diary draft saved locally" in diary.text)
    assert "QA fitted frame" in diary.text and "DRAFT" in diary.text
    driver.set_network_conditions(offline=False, latency=0, download_throughput=-1, upload_throughput=-1)
    driver.refresh()
    settled()
    diary = open_tool("Site Diary", diary_selector)
    wait.until(lambda browser: "QA fitted frame" in diary.text)
    assert "QA materials" in diary.text and "7.5" in diary.text
    driver.execute_script("arguments[0].click()",diary.find_element(By.XPATH,".//button[.='Edit diary draft']"))
    note = diary.find_elements(By.TAG_NAME,"textarea")[0]
    note.clear()
    note.send_keys("QA fitted frame and handle")
    driver.execute_script("arguments[0].click()",diary.find_element(By.CSS_SELECTOR,".camera-save"))
    wait.until(lambda browser: "QA fitted frame and handle" in diary.find_element(By.TAG_NAME,"article").text)
    assert len(diary.find_elements(By.TAG_NAME,"article")) == 1
    driver.save_screenshot(str(ARTIFACTS/"worker-site-diary.png"))
    driver.find_element(By.CSS_SELECTOR, '[aria-label="Close Site Diary"]').click()

    driver.find_elements(By.CSS_SELECTOR, ".worker-bottom-nav button")[4].click()
    wait.until(lambda browser: browser.find_elements(By.CSS_SELECTOR, ".settings-version"))
    theme_summary = driver.find_element(By.CSS_SELECTOR, ".theme-setting summary")
    theme_summary.click()
    assert len(driver.find_elements(By.CSS_SELECTOR, ".theme-presets button")) == 6
    theme_summary.click()
    wait.until(lambda browser: browser.find_element(By.CSS_SELECTOR, ".theme-setting").get_attribute("open") is None)
    driver.find_element(By.CSS_SELECTOR, ".language-setting summary").click()
    assert len(driver.find_elements(By.CSS_SELECTOR, ".language-options button")) >= 3

    install = driver.find_element(By.ID, "worker-pwa-install")
    wait.until(lambda browser: install.get_attribute("data-state") != "checking")
    assert install.get_attribute("data-state") in {"ready", "manual", "installed"}
    scope = driver.execute_async_script(
        "const done=arguments[0];navigator.serviceWorker.ready.then(r=>done(r.scope)).catch(e=>done('ERR:'+e.message));"
    )
    assert scope == BASE_URL, scope
    cache_keys = driver.execute_async_script(
        "const done=arguments[0];caches.keys().then(done).catch(()=>done([]));"
    )
    assert any(key.startswith("nosmo-work-v10105") for key in cache_keys), cache_keys
    manifest = driver.execute_async_script(
        "const done=arguments[0];fetch('/manifest.webmanifest').then(r=>r.json()).then(done).catch(e=>done({error:e.message}));"
    )
    assert manifest["name"] == "NOSMO Work", manifest
    assert manifest["display"] == "standalone", manifest
    assert {icon["sizes"] for icon in manifest["icons"]} >= {"192x192", "512x512"}, manifest

    driver.set_network_conditions(offline=True, latency=0, download_throughput=0, upload_throughput=0)
    driver.refresh()
    settled()
    assert "NOSMO Work" in driver.find_element(By.TAG_NAME, "body").text
    driver.set_network_conditions(offline=False, latency=0, download_throughput=-1, upload_throughput=-1)

    print("NOSMO_WORK_BROWSER_QA_PASS")
finally:
    try:
        driver.set_network_conditions(offline=False, latency=0, download_throughput=-1, upload_throughput=-1)
    except Exception:
        pass
    driver.quit()
