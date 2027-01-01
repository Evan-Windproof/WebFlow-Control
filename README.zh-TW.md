# WebFlow Control

[English](README.md) · [简体中文](README.zh-CN.md) · 繁體中文

WebFlow Control 是適用於桌面 Firefox 與 LibreWolf 的擴充套件，可管理代理節點、依規則處理網路請求，並在本機設定網域對應。執行時無第三方相依套件。設定頁的 **組態管理 → 語言** 可跟隨瀏覽器，或切換英文、簡體中文與繁體中文。佈景主題可跟隨系統或指定淺色、深色。

## 安裝

支援桌面 Firefox／LibreWolf 140 以上版本。在 `about:debugging#/runtime/this-firefox` 選擇 **Load Temporary Add-on**，載入 `webflow-control-1.0.0.zip` 或解壓縮後的 `manifest.json`。重新啟動瀏覽器後會移除暫時載入的擴充套件。永久安裝需使用經 Mozilla 簽署的 XPI。

## 代理與規則

在 **代理節點** 新增、編輯、刪除或選取 HTTP、HTTPS 或 SOCKS5 節點。HTTP 和 HTTPS 表示連往代理伺服器的通訊協定；SOCKS5 由代理端解析目標網域。

- **系統**保留或還原瀏覽器原有代理政策。
- **直接連線**要求瀏覽器直接連線。Firefox 要求本擴充套件具有隱私視窗存取權限。
- **全域**將可處理的請求交給選定節點。
- **規則**由上而下套用第一條符合且已啟用的規則。未比對到規則時套用預設動作，初始為 SYSTEM。

比對類型包括 DOMAIN、DOMAIN-SUFFIX、DOMAIN-KEYWORD、IP-CIDR、IP-CIDR6 和 MATCH。CIDR 比對請求網址中的字面 IP 位址。可用動作為 DIRECT、PROXY、REJECT、SYSTEM 和 MAP。**規則測試器**在本機模擬決策。

## 安裝 Linux Helper

MAP 與連線測試需要 Helper。請透過 `SHA256SUMS` 核對 x86-64 或 ARM64 安裝檔，解壓縮後在資料夾內執行：

```sh
sh install.sh install both
sh install.sh check both
```

可用 `firefox` 或 `librewolf` 取代 `both`。更新使用 `update` 後重新啟動擴充套件，移除使用 `uninstall`。在 **診斷 → 啟動 Helper** 授予原生訊息傳遞權限，並確認設定已同步。若瀏覽器套件有沙箱限制，依該套件的 Native Messaging 文件設定。詳見[安裝說明](helper/native-messaging/INSTALL.md)。

### 本機網域對應範例

1. 在含有測試檔案的資料夾執行 `python3 -m http.server 8000 --bind 127.0.0.1`。
2. 在 **網域對應**新增 `portal.example.test` → `127.0.0.1`，目標連接埠為 `8000`。
3. 建立精確 DOMAIN 規則，比對 `portal.example.test`，動作選擇 MAP 並選取該對應。
4. 啟動 Helper，切換到規則模式並授予所有網站存取權限。瀏覽 `http://portal.example.test/`，確認網址列與目標服務收到的 Host 均保留原網域。
5. 若測試 HTTPS，請讓目標服務使用瀏覽器信任且涵蓋原網域的憑證。Helper 只傳遞 TLS 流量，由瀏覽器驗證憑證。

## 記錄、組態與診斷

網路記錄預設關閉，啟用後在工作階段內保留最多 300 筆網域層級資料，排除隱私視窗。可搜尋、篩選、清除及主動匯出。連線測試只針對你指定的網址發送一次請求。匯入 JSON 時先預覽，再選擇合併或取代。舊版節點、規則順序、預設動作、對應與佈景主題會保留。診斷可核對目前生效的模式、權限、Helper 與同步狀態；匯出報告不含網域、代理位址或認證資料。

若 MAP 不生效，請檢查規則順序、對應狀態、網站權限、Helper 版本與原生連線。HTTPS 憑證錯誤請先核對原網域與服務端憑證。詳見[隱私說明](PRIVACY.md)與[安全審查](SECURITY.md)。

## 建置、測試與發行

需要 Node.js 20+、npm、Python 3 與 Go 1.24+。競態測試需要支援的 C 編譯器。執行 `npm test`、`npm run build`、`node scripts/benchmark.js`，並在 `helper/` 執行 `go test ./...`、`go test -race ./...` 與 `go vet ./...`。`scripts/release-artifacts.sh` 建置雙架構產物與 SHA256SUMS。請參閱[驗收報告](release/VALIDATION.md)、[發行流程](release/RELEASE.md)與[版本變更](CHANGELOG.md)。
