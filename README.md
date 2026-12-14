# WHOSE BAG 前台

WHOSE BAG 官網的獨立消費者前台。保留原有 React 頁面、樣式、素材、商品讀取、會員與站內結帳流程。商品後台可繼續在原系統維護同一份資料，獨立前台經由公開商品視圖讀取發布結果。

技術包含 React 19、TypeScript、Vite 6、原有 CSS、Clerk、PostgreSQL／Supabase，以及保留的兩個 Netlify Functions。PGlite 與 Playwright 僅供本機操作預覽與驗收。

## 專案結構

| 路徑 | 內容 |
|---|---|
| index.html、src/main.tsx | HTML 外殼、SEO 中繼標籤、React 掛載與前台路由 |
| src/components/ | 導覽、Banner、首頁區塊、頁尾、購物車及結帳畫面 |
| src/shop/、src/products/ | 商品列表、分類、查詢字串同步、篩選、排序、商品詳情、公開商品資料模型及 API 用戶端 |
| src/cart/ | 購物車持久化、報價、優惠碼、結帳驗證、收件資料、郵遞區號和付款請求 |
| src/member/ | 登入、復原、註冊、驗證、Google／LINE 回呼、會員中心、收藏、條款與隱私政策 |
| src/contact/、src/faq/ | 聯絡我們、表單操作預覽、購物須知、FAQ |
| src/styles.css、各功能資料夾的 CSS | 主題、字型、斷點及頁面樣式。部分 TSX 也有動態行內樣式 |
| src/data.ts、src/shop/catalog.ts、src/faq/faq-data.json | 首頁靜態資料、分類與色彩常數、FAQ 內容。商品正式資料透過 API 取得 |
| public/assets/、public/favicon.svg | 原站品牌、Banner 與商品／社群佔位圖、第三方登入圖示、favicon |
| netlify/functions/、netlify/lib/ | 公開商品及會員 API、結帳服務、收藏、公開資料查詢與輸入驗證 |
| database/ | 既有會員、權限、結帳 SQL，用於參考與本機隔離測試 |
| preview/ | 記憶體示範資料庫及與原站相同的公開商品視圖；資料隨預覽重啟重建 |
| tests/ | 購物車、商品、會員驗證、結帳服務及瀏覽器驗收 |
| docs/ | 分離說明；docs/local/ 內另有本機驗收、原始盤點及逐檔樹狀清單 |
| package.json、pnpm-lock.yaml、pnpm-workspace.yaml、tsconfig.json、vite.config.ts、netlify.toml | 依賴、指令、TypeScript、開發／預覽 API、未來部署組態 |
| .env.example、.gitignore | 環境名稱與 Git 排除規則 |

TSX 是帶 JSX 語法的 TypeScript，負責網頁結構、事件、元件狀態與部分動態樣式。TypeScript 的資料模型、服務和 Vite 組態同樣轉譯成 JavaScript。MTS 是伺服器端 TypeScript ES 模組。JSON 包括 FAQ 內容和工具設定。測試使用 JavaScript ES 模組（MJS）。

## 保留功能

- 首頁 Banner 輪播、行銷商品集合、推薦、品牌區塊、服務特色、導覽、頁尾和 RWD。
- 商品分類、搜尋、進階篩選、排序、商品詳情、舊商品網址別名、圖片、規格、顏色、優惠價、庫存、快速加車與立即結帳。
- 購物車、浮層、數量調整、移除、優惠碼、免運進度、伺服器再次報價、登入後接續購物。
- 會員登入、復原、註冊、電子郵件驗證、Google／LINE、會員中心、資料、收藏及回跳。
- 站內四步驟結帳、會員驗證、運費、收件資料、訂單隔離及付款狀態 UI。正式 ATM 取號服務尚未接上。
- 聯絡我們和購物須知。原站的關於、最新消息內頁及聯絡表單維持原有的佔位或操作預覽。

## 安裝、啟動與驗證

本次使用 Node.js 26.14.0、pnpm 11.19.0。請先安裝可執行該鎖定套件管理器版本的 Node.js 與 pnpm。從新專案根目錄執行以下指令。

~~~powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm preview:demo
~~~

開啟 [正式建置的本機示範](http://127.0.0.1:4179/)。它使用正式建置的靜態頁面和本機合成商品，不需要外部服務憑證。可用 Ctrl+C 停止。若要看原有的會員中心示範，另外啟動以下開發站，開啟登入頁並展開「會員中心本機預覽」。

~~~powershell
pnpm dev:demo --port 4180
~~~

[會員中心操作預覽](http://127.0.0.1:4180/login)

兩個本機站開著時，可另開終端機驗證。Playwright 預設使用 Microsoft Edge，Chrome 可用環境變數 BROWSER_CHANNEL=chrome 選擇。測試瀏覽器阻擋外部網路請求，涵蓋本機可重現的 UI。

~~~powershell
$env:PREVIEW_DEV_URL = 'http://127.0.0.1:4180'
node tests/storefront-browser.mjs
node tests/checkout-browser.mjs
~~~

## 實際資料串接

~~~powershell
Copy-Item .env.example .env.local
~~~

把下列授權測試設定填入自己建立的 .env.local。Clerk 前後端必須使用同一個執行個體。Clerk 允許的來源、回呼路徑及伺服器允許的來源應對應實際網域。條款與隱私政策版本在瀏覽器和伺服器應相同。

| 變數 | 使用位置與用途 |
|---|---|
| VITE_CLERK_PUBLISHABLE_KEY | 公開的 Clerk publishable key，供瀏覽器初始化 |
| VITE_MEMBER_TERMS_VERSION、VITE_MEMBER_PRIVACY_VERSION | 公開的註冊同意版本 |
| CLERK_SECRET_KEY | 伺服器驗證 Clerk 工作階段 |
| MEMBER_ALLOWED_ORIGINS | 伺服器允許的來源，多個來源以逗點分隔；不加尾斜線 |
| MEMBER_TERMS_VERSION、MEMBER_PRIVACY_VERSION | 伺服器核對會員同意版本 |
| DATABASE_URL、DATABASE_CA_CERT_BASE64 | 限定會員與結帳權限的 PostgreSQL 連線和選用 CA |
| CATALOG_DATABASE_URL、CATALOG_DATABASE_CA_CERT_BASE64 | 限定公開商品視圖唯讀權限的 PostgreSQL 連線和選用 CA |
| CHECKOUT_HOME_SHIPPING_RATES | 伺服器端 JSON。鍵為縣市或三位數郵遞區號，值為非負整數運費；null 表示不配送。例如 {"臺北市":60} |

使用 pnpm dev 執行實際串接開發模式。重新 pnpm build，再用 pnpm preview 測試真實串接設定的建置。如 4179 分配給示範站，先停止示範站或使用其他埠，並更新本機與 Clerk 允許的來源。本機兩種 Vite 入口都處理既有的同源 API 路徑。正常部署時，由伺服器函式提供兩個端點。

| 端點 | 需求 |
|---|---|
| GET /.netlify/functions/products?action=list、revision、detail | PostgreSQL 的 published_products、published_variants、published_product_urls；公開商品讀取角色只需相應視圖權限 |
| GET /.netlify/functions/products?image=… | published_product_images，只讀取已發布且允許公開的圖片 |
| POST /.netlify/functions/products?action=quote | 同源伺服器報價，核對目前售價、規格、庫存、下架和優惠 |
| GET／POST／PATCH /.netlify/functions/member | 有效 Clerk Bearer 工作階段、已驗證信箱、會員資料表與專用會員資料庫角色 |
| GET／POST /.netlify/functions/member?action=favorites | 會員的收藏表、會員列層級權限、已發布商品視圖 |
| GET／POST /.netlify/functions/member?action=checkout-* | Clerk 活躍會員、配送規則、訂單表、常用收件表、商品即時報價；正式取號須另接服務 |

前台商品同步沿用原站資料庫發布視圖和 revision 輪詢。原站的商品遷移同時建立後台表、發布視圖與收藏關聯，應由既有商品系統或資料庫維運方建立及維護。新前台直接接用符合原契約的資料庫。請先於隔離環境測試角色、結構與權限。PGlite 示範的 SQL 用於測試公開資料路徑。

Clerk 需啟用電子郵件與 Google／LINE 提供者，並設定 /auth/callback、/auth/continue 等既有回呼。原有字型連線採 Google Fonts，無法連線時使用頁面 CSS 的備援字型。客服資訊與社群欄位沿用既有前台內容。

## GitHub 上傳

須取得上傳確認後才建立遠端或推送。新資料夾已建立本機 Git，初始分支為 main。請在新專案根目錄核對檔案與排除結果，然後才建立提交。

~~~powershell
git status --short --untracked-files=all
git ls-files --others --exclude-standard
git check-ignore .env.local node_modules dist docs/local
git add .
git diff --cached --stat
git diff --cached --name-only
git commit -m "Prepare standalone WHOSE BAG storefront"
~~~

在 GitHub 建立空的 WHOSE-BAG-FRONTEND repository。可先設為 Private，依品牌授權確認公開範圍。建立時跳過 GitHub 的 README、License、Gitignore 初始化。複製你的實際 repository URL，再以 Git Credential Manager、GitHub CLI 或 SSH 驗證。

~~~powershell
git remote add origin https://github.com/OWNER/WHOSE-BAG-FRONTEND.git
git remote -v
git push -u origin main
git status -sb
~~~

在 GitHub 檢查 main 上的檔案、可見性與第一筆 commit。詳細流程見 [GitHub Docs](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)。

## 未來部署

經確認後可連接新的獨立站台與 GitHub repository。建置執行 pnpm build，發布 dist，函式來源為 netlify/functions，深層路由由 netlify.toml 回到 SPA。依 packageManager 與鎖定依賴設定相符的 Node.js／pnpm。netlify.toml 保留原站 Node.js 22 目標，本次本機環境使用 Node.js 26。部署前需在目標環境確認建置與函式執行。在主機服務設定公開環境變數及伺服器執行期變數，Clerk 回呼與允許來源要包含獨立站台網址。可先連到測試資料庫與測試 Clerk 後再驗收。其他主機也可採相同 SPA 路由與同源函式契約。只有靜態託管的環境需要另行提供這兩個 API。參考 [Netlify Functions 文件](https://docs.netlify.com/build/functions/overview/)。

## 既有缺口

- 舊官網購物車跳轉僅有規格。需取得店鋪的購物車匯入介面、商品及規格映射、瀏覽器工作階段交換方式與測試入口，再實作伺服器重算、核對金額與跳轉。
- 站內有 ATM 頁面及取號介面，現有會員 API 未設定正式金流閘道。正式取號與付款確認須另接經核准的金流服務。
- 聯絡表單、關於與最新消息及部分會員營運頁面維持原有預覽或佔位狀態。會員訂單頁的本機示範資料與既有結帳訂單查詢是不同路徑。
- 正式商品庫、Clerk 真實註冊與登入、Google／LINE 授權回呼及上線環境須連接授權的外部服務後驗收。
