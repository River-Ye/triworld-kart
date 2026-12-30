# 三界卡丁車 · Triworld Kart

[直接開始遊戲](https://kart.riverye.com/)　·　[甩尾與雙人對戰攻略](https://kart.riverye.com/race-guide.html)　·　[用 Docker 啟動](#用-docker-啟動)　·　[賽道與車手圖鑑](docs/catalog.md)　·　[30 條賽道俯視圖](docs/circuits.svg)　·　[模擬測試結果](docs/simulation.md)　·　[AI 道具平衡](docs/item-balance.md)

![台灣海岸賽道上的黑熊車手](public/cover.png)

繁體中文 3D 派對賽車。台灣環島、天空群島和星際快遞各有 10 條競速賽道、10 位原創車手。首場即可跨世界選角，每位車手能選均衡、極速、加速、靈活或甩尾。三座競技場另外計算。

## 用 Docker 啟動

Docker 提供本機網頁版，遊戲由支援 WebGL 2 的瀏覽器執行。支援 Linux 容器的 x86-64（Intel／AMD）與 ARM64（含 Apple Silicon）電腦。主機不用安裝 Node.js、npm 或 Electron，也不用把顯示卡交給容器。

1. Windows 或 macOS 可安裝 Docker Desktop。Windows 請使用 Linux 容器。Linux 可安裝 Docker Engine、Buildx 和 Compose 外掛。請確認 Docker 已啟動，且 `docker compose version` 可執行。[Docker 安裝說明](https://docs.docker.com/compose/install/)
2. 在 PowerShell 或終端機執行下列指令。若已下載[原始碼 ZIP](https://github.com/River-Ye/triworld-kart/archive/refs/heads/main.zip)，解壓縮後進入含 `compose.yaml` 的資料夾，直接執行最後一行。首次建置需要連網下載映像與相依套件。

```sh
git clone https://github.com/River-Ye/triworld-kart.git
cd triworld-kart
docker compose up --build -d --wait
```

等候服務通過健康檢查後，開啟 [http://127.0.0.1:8313/](http://127.0.0.1:8313/)，選「單人競速」即可開始。之後可離線從本機容器載入遊戲。若要免開容器遊玩，請先確認瀏覽器顯示「離線資源就緒」，並保留網站資料。

| 操作 | 在專案目錄執行 |
| --- | --- |
| 查看狀態與連接埠 | `docker compose ps` |
| 查看啟動紀錄 | `docker compose logs --tail=50 web` |
| 暫停服務、保留容器 | `docker compose stop` |
| 再次啟動已停止的容器 | `docker compose start` |
| 更新 Git 版本 | `git pull --ff-only` 後執行 `docker compose up --build -d --wait` |
| 移除這個專案的容器與網路 | `docker compose down` |

進度存在各自的瀏覽器。`docker compose down` 會保留瀏覽器存檔。換電腦、網址或連接埠前，先從「職涯收藏」匯出備份，換到新網址再匯入。更新後若看到舊版，請關閉該網址所有分頁再開啟。

### 改連接埠或讓手機連線

預設只開放本機。若 8313 已被占用，在 `compose.yaml` 同層建立 `.env`，寫入 `KART_PORT=8314`，再執行 `docker compose up -d --wait`，改開 [http://127.0.0.1:8314/](http://127.0.0.1:8314/)。

只想讓手機在可信任的私人 Wi-Fi 載入遊戲時，可以把下列內容放進 `.env`。請將範例 IP 換成執行 Docker 的電腦在區網內的 IPv4 位址，再執行 `docker compose up -d --wait`。手機連上相同 Wi-Fi 後開啟 `http://192.168.1.20:8313/`。不再分享時移除 `KART_BIND` 並重新執行啟動指令。

```dotenv
KART_BIND=192.168.1.20
KART_PORT=8313
```

一般區網 HTTP 網址適合單人遊玩。遊戲的 WebRTC 雙向配對、相機和離線快取需要安全來源。多人對戰可讓各台電腦從各自的 `127.0.0.1` 開啟同一版遊戲，或讓手機與電腦一起使用 [HTTPS 正式站](https://kart.riverye.com/)。自行架設時也可在容器前方配置具受信任憑證的 HTTPS 反向代理。房主仍由玩家在遊戲內建立。Mac App 的單掃開房與原生離線封裝請參考[聚會模式](#聚會模式)與[開發與驗證](#開發與驗證)。

### 將映像帶到離線電腦

在可連網的電腦上，依目標電腦的 CPU 建置並匯出映像。以下為 x86-64 範例。Apple Silicon 或其他 ARM64 電腦請將這兩組指令中的 `amd64` 全部換成 `arm64`。

```sh
docker buildx build --platform linux/amd64 --load -t triworld-kart:1.3.0-amd64 .
docker image save -o triworld-kart-1.3.0-amd64.tar triworld-kart:1.3.0-amd64
```

將檔案複製到已安裝 Docker 的目標電腦，執行下列指令。若收到的是壓縮檔，將 `-i` 後的檔名換成實際的 `.tar.gz` 檔名即可。請先停止占用 8313 的服務，或改用其他主機連接埠。

```sh
docker image load -i triworld-kart-1.3.0-amd64.tar
docker run --rm -d --name triworld-kart -p 127.0.0.1:8313:8080 triworld-kart:1.3.0-amd64
```

開啟 [http://127.0.0.1:8313/](http://127.0.0.1:8313/) 即可遊玩。結束後執行 `docker stop triworld-kart`。

## 第一次遊玩

桌上型或手機瀏覽器需支援 WebGL 2。選「單人競速」→ 選車手 →「選擇賽事」→「開始比賽」。先試一圈「日月潭晨光」。倒數到 1 再踩油門可以加速起跑。入彎同時轉向與甩尾，放開甩尾就能消耗蓄力加速。飛越跳台時按住甩尾，落地還能再加速。

| 鍵盤 | 左右 | 油門與煞車 | 甩尾 | 道具 | 重置 |
| --- | --- | --- | --- | --- | --- |
| P1 | ← → | ↑ ↓ | Shift | Space | Enter |
| P2 | A D | W S | Q | E | Z |
| P3 | J L | I K | U | O | M |
| P4 | F H | T G | R | Y | V |

單人也可用 WASD。按 Esc 開啟選單。房主可暫停全場。遊戲手把用左搖桿轉向，A 或 RT 加速，B 或 LT 煞車，LB 甩尾，RB 或 X 使用道具，Y 重置。多人選角時點擊手把編號，可以調換手把，或替本機其他席位指定車手存檔。鍵盤同按鍵數依硬體而異。

手機建議橫向握持，預設自動油門，按住煞車可減速或倒車。需要傾斜控制時，在 HTTPS 頁面點手機圖示、授權後水平握穩約一秒，按第二次切回觸控。感應器或相機若未授權，仍可用觸控與 QR 截圖配對。

## 賽事

- 開過橘黃色「？」箱會自動抽取一件道具。畫面右上角會顯示道具名稱。按空白鍵（P1）、手機的「道具」鍵或手把 RB / X 使用。一次只能保留一件，暈眩時須等恢復再按。
- AI 會自行撿箱、攻擊其他 AI 或玩家，並在使用流星彈前等對手免疫結束。被擊中時，名次下的紅色提示會顯示攻擊來源及道具。競速賽每台車每圈只能領取同一排箱子一次。
- 經典道具賽有流星彈、脈衝波、能量盾與渦輪瓶。瘋狂派對另有換位器、龍捲風與磁力場。團隊競賽依席位交錯分成紅、藍兩隊，渦輪可幫隊友加速。技術競速及個人計時關閉道具。
- 每站按名次分配 15、12、10、9、8、7、6、5、4、3、2、1 分。第一位真人完賽後最多等待 45 秒。團隊盃依各隊所有站的累計分判定。
- 計時積分戰每次有效命中得 1 分，3 格生命歸零後 3 秒重生，滿 3 分鐘結算。生存淘汰戰被擊倒即觀戰，最後存活者勝出。180 秒仍多人存活時，比生命、得分與距中心遠近。
- 自由單場、10 個三站盃、6 個五站盃、自訂 1–30 站、單人計時與職涯挑戰。個人計時以賽道和圈數分開記錄。
- 職涯挑戰以每個世界的最佳頒獎台名次收藏獎牌。完成首場、贏一場、取得三世界獎牌即可逐項解鎖外觀，車輛性能不變。

## 聚會模式

同機最多 4 人。區網模式每人各占一席，整場最多 12 人，房主可選 AI 補位。複數裝置請確認主畫面底部的版本相同，Wi-Fi 允許裝置互連。只與信任的朋友交換邀請。

1. 房主選「區網對戰」→「建立房間」。選好同機人數、車手與賽程後進入大廳。
2. 獨立參賽時，房主每次按「邀請玩家」配對一台裝置。客人選「加入比賽」，選角後加入。若手機只當控制器，請在大廳按對應的「配對本機手把」，手機選「手機當手把」與本機 P 編號。控制器不另占車位。
3. **Mac 單掃**　App 內選 Mac 區網開房，在手機上用系統相機掃邀請網址。無外網也可以取得遊戲。每個網址限一次，3 分鐘有效。HTTP 與 WebSocket 未加密，只在可信任的私人 Wi-Fi 使用，勿在公共網路開放。首次連線可能需允許 macOS 區域網路及防火牆權限。
4. **手機或瀏覽器開房**　各自先完整載入 HTTPS 遊戲頁。朋友掃房主的邀請碼，房主再掃朋友的回覆碼。若 QR 包含多幀請保持鏡頭穩定直到完整讀取。可改用「讀取 QR 截圖」。每支手機獨立參賽時，12 人最少需 22 次掃描。沒有外部訊號、STUN 或 TURN 服務，訪客網路隔離可能讓裝置無法直連。
5. 房主失聯時比賽停下，從最後有效狀態起最多等 30 秒。若無法恢復，開啟「區網對戰」接續最近盃賽，手動重組原席位。已確認的站次會保留，中斷站重跑。原 P1 的積分由新房主的第一席接手，重建時請協調席次。單場需重開。

## 音樂與音效

首頁右上角、比賽暫停選單和手機手把都可分開切換喇叭（音效）與音符（背景音樂）。第一次操作後啟用音訊，配樂從比賽開始循環。設定各自保存在這個裝置的瀏覽器或 App。房主暫停時，所有玩家跟著靜音。加入者打開選單時，比賽照常進行。

車輛相撞或撞牆會發出撞擊聲。道具命中時，攻擊者與被擊中的玩家都聽得到，護盾擋擊則有獨立提示。分割畫面的各席共用一組混音。房主只同步短時間內的賽事事件，裝置在本地播放並去除重複提示。手機手把只接收對應席位的音效事件與車速。

## 離線與備份

- 網站首次載入後會在允許 Service Worker 的瀏覽器快取同版本的遊戲資源。等「離線資源就緒」再中斷外網。瀏覽器若清除快取，需重新連線。更新時請關閉這個遊戲的所有分頁再開啟。
- Apple Silicon Mac 版直接雙擊 App，首次執行也無需下載資源。這是本機 ad hoc 簽署版本，未經 Developer ID 簽署及 Apple 公證。
- 網站以 IndexedDB 儲存，Mac 使用 App 資料目錄。不同網站來源、不同裝置與不同的區網網址不共用紀錄。換裝置前在「職涯收藏」匯出個人備份，另一端匯入時先預覽並另存。盃賽續跑檔獨立匯出。兩種檔案均不含配對碼。
- 房主掌握比賽判定，無中央帳號、對戰伺服器或雲端存檔。請勿公開分享配對截圖、比賽連線紀錄或個人備份。

## 開發與驗證

只用 Docker 也能執行單元測試。在專案目錄執行 `docker build --target test --progress=plain .`。正式映像只會從建置階段複製 `dist/`，由非 root 的 Caddy 提供靜態檔案。

若在主機開發，使用 Node.js 24 以上與 npm。瀏覽器測試需已安裝 Chrome。Apple Silicon 離線包在 macOS 建置。

```sh
npm ci
npm run dev
npm test
npm run build
npm run e2e
node --import tsx scripts/catalog.ts
npm run mac
node scripts/check-mac.mjs
```

`npm run build` 產生可部署到子路徑的 `dist/`，內含快取清單與區網配對版號。版號由 TypeScript 遊戲程式和套件清單計算，讓 Git、ZIP 與 Docker 建置可以互相配對。原有 1.3.0 客戶端保留 `bb67cf02`。`npm run mac` 將 App 輸出至 `release/Triworld Kart-darwin-arm64/`。若需要在可信任區網測試一次性網址，可執行 `node scripts/check-lan.mjs`。它會暫時開啟區網服務，以同機全新 Chrome 環境模擬手機加入。共用網路請勿執行這項測試。

比對與瀏覽器測試都會連到 `127.0.0.1`。若先前開啟了區網分享，請先移除 `.env` 裡的 `KART_BIND`。如要比對 Docker 與本機建置，請執行 `npm run build` 和 `docker compose up --build -d --wait`，再執行 `node scripts/check-docker.mjs`。自訂連接埠時，請在終端機設定與 Compose 相同的 `KART_PORT` 環境變數。`npm run e2e` 會在設定該變數時直接測試容器，未設定時則自行啟動 Vite 預覽。要測試預設容器，可在 macOS 或 Linux 執行 `KART_PORT=8313 npm run e2e`。在 PowerShell 先執行 `$env:KART_PORT = "8313"`，再執行 `npm run e2e`。

### 重跑完整測試

```sh
node --import tsx scripts/matrix.ts test-results/simulation
node scripts/check-render.mjs test-results/render
node scripts/check-audio.mjs
node scripts/check-devices.mjs
node scripts/check-ios.mjs SE Phone15 Air
node scripts/check-party.mjs 4 --ranks
node scripts/check-party.mjs 1 --ranks
```

- 模擬核心負責交叉測試所有車手、駕駛風格、賽道和規則，另跑越界等極端操作。結果存於 JSON 與逐車 CSV。
- 渲染測試用 Chrome 檢查 3D 場景、頭像、分割鏡頭、畫布尺寸和資源回收。加上 `--bench-only` 可單獨量測。請一次執行一項測試，避免系統負載影響計時。
- 音訊測試使用兩個 Chrome 環境連線互射、取箱並撞車，透過 Web Audio 量測事件音、音樂及暫停時的輸出，不錄製系統聲音。
- 裝置測試讀取 `dist/`，依不同視窗尺寸、像素比、觸控與鍵盤走過 40 組選單與比賽流程。加上 `--quick` 可抽測排版。觸控模擬不包含實體手機的熱降頻和感應器精度。
- Safari 測試需要 Xcode 及相符的 iOS 模擬器執行環境。上例指定 iOS 17.0，另可選 `Pro`（26.5）、`iPad`（27.3）。腳本會建立臨時裝置、用頁面程式選角和起跑，核對音檔解碼、速度及按鍵位置，最後移除該次建立的模擬器。
- 兩場 12 人測試使用獨立 Chrome 環境，經 QR 圖檔與 WebRTC 配對。分別模擬 4 人同機加 8 個訪客，以及手機開房加 11 個訪客。這些結果驗證同步，不代表 12 支實體手機在無線環境中的幀率或延遲。

| 模組 | 內容 |
| --- | --- |
| `src/sim.ts` | 固定 60 Hz 模擬、賽道控制點、AI、碰撞與比賽結果 |
| `src/view.ts`、`src/drivers.ts` | Three.js 角色模型、分割鏡頭及場景 |
| `src/controls.ts`、`src/ui.ts` | 控制器、選單與賽中資訊 |
| `src/audio.ts`、`src/race-audio.ts`、`src/pad-audio.ts` | 混音、比賽音效事件與手機手把播放 |
| `src/league.ts`、`src/room.ts` | 盃賽、進度驗證、玩家與控制器席位 |
| `src/main.ts`、`src/net.ts` | 遊戲流程、狀態同步、QR 配對與連線 |
| `mac/` | Electron 沙箱、私人網路開房與本機存檔 |

遊戲的正式網址是 [kart.riverye.com](https://kart.riverye.com/)。GitHub Pages 的自訂網域設定搭配 Cloudflare DNS 的 `kart` 別名，指向 `river-ye.github.io`。首頁、[robots.txt](public/robots.txt) 和 [sitemap.xml](public/sitemap.xml) 使用同一個 HTTPS 網址。遊戲不會快取搜尋引擎專用的兩個檔案。

瀏覽器會按網域分開保存進度。舊網頁有存檔時，請在仍可開啟的舊分頁或舊版離線快取中，從「職涯收藏」逐一匯出車手及需要的續跑賽程，再到新網址匯入。請勿先清除原站資料。Mac App 仍使用本機存檔。

推送 main 會執行單元測試、建置、比對 Docker 與 Pages 網站檔案，並讓 Chrome 在容器提供的網站執行核心流程，再由 GitHub Actions 發布 Pages。要退回舊版可在 main 上還原異常變更並重新部署，再從同一提交重建 Mac 版。更新前請先匯出備份。

原創 3D 車手、賽道和場景由程式生成。封面是為本作以 ImageGen 製作的原創插畫。原創配樂《Overdrive》及碰撞、命中與護盾音效用 OpenAI Sound 產生，再剪輯、調整音量與製作循環。字型、圖示及其他相依套件資訊見 [第三方聲明](public/NOTICES.txt)。
