# DCA Mate: tính năng và logic hiện tại

Tài liệu này mô tả app đang làm gì và tính toán thế nào, để đọc lại khi cần sửa hoặc mở rộng.
Danh sách test case chi tiết nằm ở [test-cases.md](test-cases.md).

## 1. App dùng để làm gì

Trợ lý cho **một nhà đầu tư cá nhân** mua cổ phiếu Việt Nam theo kế hoạch:

- Ghi lại từng lệnh mua/bán, tự tính giá vốn trung bình, giá hòa vốn, lãi/lỗ.
- Lập kế hoạch **DCA** (mua thêm khi giá giảm) và **chốt lời** (bán dần khi giá tăng) theo từng nấc.
- Kiểm tra giá định kỳ, khi giá chạm nấc thì **nhắc qua Telegram** và hiện cảnh báo trên web.
- Giữ kỷ luật: lập kế hoạch lúc tỉnh táo, rồi làm đúng kế hoạch khi thị trường biến động.

## 2. Công nghệ và chi phí

| Thành phần | Dùng gì | Ghi chú |
|---|---|---|
| Web + API | Next.js 16 (App Router, Cache Components), TypeScript, Tailwind v4 | Deploy Vercel gói Hobby (miễn phí), region `sin1` |
| Database | Neon Postgres + Drizzle ORM | Chạy local không cần Neon: tự dùng PGlite (Postgres nhúng) lưu ở `.data/` |
| Giá cổ phiếu | API công khai VPS → SSI → DNSE | Nguồn này lỗi thì tự thử nguồn khác; có thể nhập giá tay |
| Kiểm tra giá định kỳ | Production: cron-job.org gọi `/api/cron/check-prices` mỗi 5 phút. Local (`next dev`): `src/instrumentation.ts` tự gọi route này mỗi 5 phút (tắt bằng `LOCAL_CRON=0`) | Ngoài phiên (ngoài T2–T6 9h–11h30, 13h–15h giờ VN) route tự bỏ qua. Mỗi lần gọi được ghi vào `app_settings` (`cron_last_at`, `cron_last_result`, `cron_rejected_at` khi sai secret); Cài đặt cảnh báo nếu chưa từng gọi, bị từ chối, hoặc trong phiên mà quá 15 phút không gọi |
| Thông báo | Telegram Bot | |
| Đăng nhập | 1 mật khẩu trong `APP_PASSWORD`, cookie ký HMAC giữ 30 ngày | Không đặt `APP_PASSWORD` thì bỏ qua đăng nhập (kể cả khi deploy) |
| Font, UI | IBM Plex Sans (có dấu tiếng Việt), icon SVG tự vẽ | Thiết kế mobile-first, có dark mode |

## 3. Các màn hình

| Trang | Nội dung |
|---|---|
| **Tổng quan** `/` | Vốn đang rót, giá trị thị trường, lãi/lỗ tạm tính, lãi đã chốt ("Chưa chốt" khi chưa bán lần nào); các nấc sắp chạm; **Biểu đồ danh mục** (Giá: % biến động giá từng mã đang giữ, tối đa 1 năm, có đường giá vốn khi giữ 1 mã; Tài sản: giá trị thị trường so với vốn và lãi/lỗ trong kỳ, đã trừ phí và thuế bán như ô tổng quan; Theo mã: chỉ hiện khi giữ từ 2 mã; khung 1D/1W/1M/3M/6M/1Y tính tròn theo lịch: 1D là phiên gần nhất (nến 5 phút, so với giá tham chiếu), 1W từ thứ Hai, 1M từ ngày 1 tháng này, 3M/6M/1Y từ ngày 1 của tháng cách 2/5/11 tháng; có xem dạng bảng); thẻ từng mã đang giữ; mục "Đã đóng" |
| **Thêm mã** `/positions/new` | Desktop 2 cột: trái là lệnh mua đầu tiên + nút Lưu (dính khi cuộn), phải là kế hoạch DCA và chốt lời. Gõ mã thì tự nhận sàn và giá hiện tại |
| **Chi tiết mã** `/positions/[id]` | Chỉ số vị thế; bậc thang kế hoạch (các nấc xếp theo giá); mô phỏng DCA; sửa kế hoạch; lịch sử lệnh; ghi lệnh mua/bán; luận điểm đầu tư; nhập giá tay |
| **Cảnh báo** `/alerts` | Tab "Cần xử lý" / "Đã xử lý"; mỗi cảnh báo có giá chạm, việc cần làm, nấc; nút "Đã làm, ghi lệnh" và "Bỏ qua" |
| **Thống kê** `/stats` | Lời cao nhất, lỗ sâu nhất mỗi phiên (theo giá cao/thấp trong ngày so với giá vốn TB cuối ngày), gộp theo tháng/năm, lọc cả danh mục hoặc từng mã (kể cả mã đã đóng). Biểu đồ biên độ + bảng; bấm tháng/năm trong bảng để xem chi tiết |
| **Cài đặt** `/settings` | Trạng thái cấu hình, hướng dẫn Telegram và cron-job.org, nút kiểm tra giá ngay |
| **Đăng nhập** `/login` | |

## 4. Quy tắc tính toán

Toàn bộ phép tính nằm trong [src/lib/calc.ts](../src/lib/calc.ts) (hàm thuần, có unit test), dùng chung cho giao diện, server và cron.

### 4.1 Giá vốn, hòa vốn, lãi/lỗ

- **Giá vốn TB** = (tổng tiền mua + phí mua) / khối lượng đang giữ. Bán không làm đổi giá vốn TB.
- **Lãi đã chốt** của một lệnh bán = tiền bán − phí − thuế − giá vốn TB × KL bán.
- **Giá hòa vốn** = giá vốn TB / (1 − phí bán − thuế bán).
- **Lãi/lỗ tạm tính** = giá hiện tại × KL × (1 − phí bán − thuế bán) − vốn đang giữ.
- Phí mặc định 0,15% mỗi chiều (đổi được qua `NEXT_PUBLIC_BUY_FEE_RATE`, `NEXT_PUBLIC_SELL_FEE_RATE`), thuế bán 0,1%.
- Bán hết thì vị thế chuyển sang **Đã đóng**. Mua lại sau đó thì tính lại từ đầu.

### 4.2 Bước giá và lô

- **Bước giá HOSE:** dưới 10.000 là 10đ, từ 10.000 đến dưới 50.000 là 50đ, từ 50.000 là 100đ. **HNX và UPCoM:** 100đ.
- Giá nấc DCA làm tròn **xuống**, giá nấc chốt lời làm tròn **lên** theo bước giá. Có trừ sai số số thực, VD 21.000 × 1,1 vẫn ra 23.100.
- Khối lượng theo kế hoạch làm tròn xuống **lô 100**.

### 4.3 Chuỗi DCA (mua thêm khi giá giảm)

Các nấc nối tiếp nhau theo đúng thứ tự trong kế hoạch:

| Nấc | Tính % giảm từ |
|---|---|
| Nấc đầu tiên còn chờ | **Giá chốt mốc của nấc DCA gần nhất đã xong**: giá khớp nếu đã làm, giá mốc nếu đã bỏ qua; chưa có nấc nào xong thì từ **giá vốn TB** |
| Các nấc sau | **Giá mua của nấc trước** |

- **Bỏ qua một nấc vẫn giữ mốc:** lúc bấm "Bỏ qua", app lưu giá kế hoạch hiện tại của nấc làm giá mốc (cột `filled_price`). Nấc bỏ qua không mua gì, nhưng các nấc sau vẫn tính tiếp từ giá mốc này. Nhờ vậy nấc sau không bị kéo về đúng giá của nấc vừa bỏ qua và nhắc lại ngay. Ví dụ bỏ qua nấc 1 (mốc 18.900) thì nấc 2 vẫn ≤ 17.000, giá phải xuống 17.000 mới nhắc.

- Lệnh mua thêm **ngoài kế hoạch** chỉ làm đổi giá vốn TB, không làm mốc tính nấc.
- Nấc đã nhắc nhưng chưa ghi lệnh được coi như sẽ khớp khi tính các nấc sau.
- Mỗi nấc hiện: mua khi giá ≤ X, số tiền, **giá vốn sau DCA**.

Ví dụ: mua 21.000 × 1.000 cp (giá vốn 21.032 gồm phí), 3 nấc −10%:
nấc 1 ≤ 18.900 → nấc 2 ≤ 17.000 → nấc 3 ≤ 15.300.

**"Nếu khớp hết N nấc"** hiện: tổng vốn, **lỗ tạm tính** (bằng tiền và %) tại giá nấc cuối, tổng KL, giá vốn TB, % giá cần hồi để hòa vốn.

### 4.4 Chuỗi chốt lời (bán dần khi giá tăng)

| Nấc | Tính % tăng từ |
|---|---|
| Nấc 1 | **Giá vốn TB hiện tại** (chưa DCA là giá gốc, đã DCA là giá vốn sau DCA) |
| Các nấc sau | **Giá của nấc trước**; nấc đã bán dùng giá bán thực tế, nấc bỏ qua dùng giá mốc lúc bỏ qua (và không bán cổ nào) |

- **% bán** tính trên **số cổ còn lại sau nấc trước**; đặt 100% là bán hết.
- Mỗi nấc hiện: bán khi giá ≥ X, **số cổ bán, số cổ còn lại, tiền lãi** (so với giá vốn, đã trừ phí và thuế).
- Mẫu nhanh: "3 nấc" (+10% bán 30%, +20% bán 50%, +30% bán 100%), "2 nấc", "Bán hết +20%".

Ví dụ với 1.000 cp, giá vốn 21.032: bán ≥ 23.150 (300 cp) → ≥ 27.800 (300 cp, vì 50% của 700 làm tròn lô ra 300) → ≥ 36.150 (400 cp).

### 4.5 Đối chiếu lệnh tay với kế hoạch

Khi ghi lệnh mua/bán tay (không bấm "Đã làm" ở nấc), app so sánh lệnh với kế hoạch (`planHints`, `classifyTrade`):

| Lệnh | Kết quả |
|---|---|
| Mua giá ≥ giá vốn TB | Ngoài kế hoạch: chỉ ghi lệnh |
| Mua giá ≤ giá nấc DCA đang chờ | **Tự đánh dấu nấc đó đã làm**, lưu giá khớp |
| Mua dưới giá vốn và dưới mốc nhưng chưa tới nấc | **Popup "Giá mua lệch kế hoạch DCA"**: "Thêm nấc mới và ghi lệnh" hoặc "Hủy" |
| Bán | Đối xứng với chốt lời: ≥ nấc đang chờ thì tự đánh dấu; trên giá vốn nhưng chưa tới nấc thì hiện popup thêm nấc chốt lời |
| Bán đúng bằng số đang giữ | **Popup "Bán hết?"**: bán hết đồng nghĩa với đóng mã |

**Thêm nấc mới:** nấc mới ở trạng thái đã làm, có % tính từ mốc hiện tại và KL của lệnh (với lệnh bán thì % bán = KL bán / KL đang giữ). Nấc mới đặt vào **vị trí của nấc đang chờ**, nấc đó và các nấc sau **lùi xuống 1 bậc** và được tính lại từ giá vừa khớp.

### 4.6 Trạng thái nấc

| Trạng thái | Ý nghĩa |
|---|---|
| Chờ | Chưa chạm |
| Đã nhắc | Giá đã chạm, đã gửi cảnh báo, chờ người dùng xử lý |
| Đã làm | Đã có lệnh thật; lưu **giá khớp**. Bị khóa trong "Sửa kế hoạch" (không sửa, không xóa) |
| Bỏ qua | Không mua/bán nữa; lưu **giá mốc** (giá kế hoạch lúc bỏ qua) để các nấc sau vẫn tính tiếp từ đó. "Khôi phục" thì xóa giá mốc |

- Nút **"Đã làm"** (ở bậc thang hoặc ở trang Cảnh báo) mở **popup xác nhận**: giá và KL điền sẵn theo nấc, sửa được; hiện giá vốn trước → sau lệnh (hoặc tiền lãi nếu bán). Bấm xác nhận là ghi lệnh luôn.
- **Khôi phục** (ở bậc thang) đưa nấc về trạng thái chờ.
- **Xóa một lệnh theo kế hoạch** trong lịch sử thì nấc tương ứng về trạng thái chờ.
- Lịch sử lệnh ghi nhãn **"Done theo kế hoạch · Nấc …"** cho lệnh thực hiện theo nấc.

### 4.7 Cảnh báo

- Lúc tạo vị thế, giá hiện tại lấy từ nguồn giá thị trường (không phải giá mua); mọi nguồn đều lỗi thì tạm dùng giá mua, nhãn hiện "Giá lúc mua".
- Cron (hoặc nút "Cập nhật giá", hoặc nhập giá tay) lấy giá, so với kế hoạch. Nấc chạm lần đầu thì tạo cảnh báo, chuyển nấc sang "Đã nhắc" và gửi Telegram. **Mỗi nấc chỉ nhắc 1 lần.**
- **Trang đang mở tự cập nhật giá:** trình duyệt giữ trang đã tải 5 phút (`staleTimes`) để chuyển trang nhanh, nên khi cron cập nhật giá ngầm thì trang cũ không tự biết. `PriceAutoRefresh` (gắn ở layout) hỏi `/api/price-version` (lần cập nhật giá và lần tạo cảnh báo gần nhất) mỗi 60 giây khi tab đang hiện và ngay khi quay lại tab; chuỗi này đổi thì `router.refresh()` để lấy giá mới và bỏ cache cũ.
- **Tin Telegram** gộp mọi cảnh báo mới trong 1 tin, chia 2 khối tách bạch: **🔴 MUA THÊM (DCA)** và **🟢 CHỐT LỜI (BÁN)**. Mỗi nấc ghi: mã và nấc, giá chạm, việc cần làm ("MUA 1.000 cp" / "BÁN 300 cp, còn lại 700 cp"), giá vốn trước → sau (DCA) hoặc lãi ước tính (chốt lời). Dưới tin có nút **"Mở <mã>"** vào thẳng trang chi tiết và **"Xem tất cả cảnh báo"**. Địa chỉ web lấy từ `APP_URL`, không có thì dùng domain production Vercel; chạy local (localhost) thì Telegram không nhận nút nên link được ghi thẳng trong tin.
- Ở trang Cảnh báo: "Đã làm, ghi lệnh" mở popup ghi lệnh; "Bỏ qua" và "Bỏ qua tất cả" có **popup xác nhận**. Cảnh báo đã xử lý **không hoàn tác được** (server cũng chặn).
- Code tính cắt lỗ và trailing stop vẫn còn trong `evaluatePrice` nhưng không còn ô nhập trên giao diện, nên không bao giờ kích hoạt.

### 4.8 Kiểm tra ô nhập

Quy tắc nằm ở [src/lib/validate.ts](../src/lib/validate.ts), dùng chung cho giao diện và server:

| Ô | Giới hạn |
|---|---|
| Giá | 1.000 – 5.000.000đ, đúng bước giá của sàn |
| Khối lượng | > 0; bán không quá số đang giữ |
| Phí, thuế | Không âm, ≤ 1% giá trị lệnh |
| Ngày | Không ở tương lai |
| Nấc DCA | Giảm 0,1 – 99%; KL là bội số của 100 |
| Nấc chốt lời | Tăng 0,1 – 1000%; bán 0,1 – 100% |

Ô sai thì viền đỏ, có dòng lỗi bên dưới; form còn ô lỗi thì **nút gửi bị khóa**.

## 5. Dữ liệu

Schema ở [src/db/schema.ts](../src/db/schema.ts), migration trong `drizzle/` (local tự chạy khi khởi động; Neon chạy `npm run db:migrate`).

| Bảng | Cột chính |
|---|---|
| `positions` | mã, sàn, trạng thái (mở/đóng), luận điểm, giá gần nhất, đỉnh giá |
| `transactions` | mua/bán, ngày, giá, KL, phí, thuế, ghi chú, `level_id` (nấc mà lệnh thực hiện) |
| `plan_levels` | loại (DCA/chốt lời), %, KL hoặc % bán, trạng thái, `filled_price` (giá khớp thực tế), `sort_order` (thứ tự trong chuỗi) |
| `alerts` | loại, giá chạm, nội dung, trạng thái (mới / đã làm / bỏ qua) |

Các cột `max_capital`, `stop_loss_pct`, `trailing_pct` vẫn còn trong bảng `positions` nhưng giao diện không còn dùng.

## 6. Test

- `npm test`: 45 unit test cho phần tính toán và kiểm tra ô nhập.
- `npm run test:e2e`: build rồi chạy 24 case trên Chrome với database tạm (không đụng `.data/`). Danh sách ở [test-cases.md](test-cases.md).

## 7. Lịch sử thay đổi chính

Theo thứ tự đã làm:

1. Dựng dự án: Next.js 16, Drizzle, Neon/PGlite, đăng nhập 1 mật khẩu, lấy giá nhiều nguồn, Telegram, route cron, các trang chính.
2. UI/UX: mobile-first, thanh tab dưới đáy, dark mode, bậc thang kế hoạch, mô phỏng DCA, kiểm tra trên trình duyệt thật.
3. Chuỗi DCA nối tiếp: bỏ chế độ "theo giá mua đầu"; nấc sau tính từ giá mua của nấc trước; nấc đầu tính từ giá khớp nấc gần nhất hoặc giá vốn TB.
4. Chốt lời nối tiếp từ giá vốn TB; hiện số cổ bán, số còn lại, tiền lãi; % bán tính trên số còn lại.
5. "Nếu khớp hết" hiện tổng vốn và lỗ tạm tính; bảng mô phỏng gồm nấc đã làm, dòng hiện tại, nấc còn chờ.
6. Bỏ "Quản trị rủi ro" (cắt lỗ, trailing stop, vốn tối đa) khỏi giao diện.
7. Cài skill UI/UX Pro Max: font IBM Plex Sans, icon SVG thay emoji, label rõ ràng, focus và con trỏ, trang thêm mã 2 cột, sửa tràn ngang trên mobile.
8. Nút "Đã làm" thành popup xác nhận ghi lệnh luôn; mua tay tự khớp nấc; lưu giá khớp và thứ tự nấc; popup thêm nấc khi mua/bán lệch kế hoạch.
9. Khóa nấc đã làm; nút "Lưu kế hoạch" góc phải; nhãn "Done theo kế hoạch" trong lịch sử lệnh.
10. Kiểm tra ô nhập dùng chung client/server; nút bán nhanh theo % kế hoạch chốt lời.
11. Bán hết thì đóng mã (popup xác nhận); bỏ card "Quản lý"; trang Cảnh báo thiết kế lại, không còn hoàn tác.
12. Bộ test e2e tự động và tài liệu test case.

## Giao diện và chuyển động

- Mọi trang trong app dùng chung độ rộng của layout (tối đa 72rem); trang Cài đặt chia 2 cột trên desktop.
- Điều hướng trên điện thoại (dưới 768px): nút ☰ ở thanh trên mở drawer từ cạnh phải (Thêm mã, Tổng quan, Cảnh báo, Cài đặt); nút ☰ có chấm đỏ khi có cảnh báo mới. Không còn thanh tab dưới đáy.
- Trên điện thoại (dưới 1024px), "Ghi lệnh" và "Sửa kế hoạch" mở thành bottom sheet (`Sheet` trong `form-controls.tsx`, dùng `<dialog>` gốc). Desktop vẫn giữ bố cục cũ trong trang. Vào trang từ "Đã làm, ghi lệnh" (`?trade=`) thì sheet ghi lệnh tự mở.
- Chuyển động theo skill `animate` (`.claude/skills/animate`): token `--ease-out`, `--ease-in-out`, `--ease-drawer` trong `globals.css`. Nút nhấn thu nhỏ 0.97 trong 160ms; popup mờ dần và phóng từ 0.96 trong 250ms; sheet trượt từ đáy 500ms; thông báo kết quả hiện ra 200ms. Biểu đồ không có hiệu ứng (số liệu đọc hằng ngày không nên chuyển động).
- Bật "Giảm chuyển động" trong hệ điều hành thì bỏ dịch chuyển, phóng to; chỉ giữ hiệu ứng mờ dần.
- Lịch sử giá ngày lấy từ DNSE, cache vài giờ (`fetchDailyCloses`, `"use cache"`); nến 5 phút cho khung 1D cache vài phút (`fetchIntraday`). Nguồn lỗi thì biểu đồ vẽ theo giá khớp lệnh và giá hiện tại.

## SEO

- Tiêu đề, mô tả, từ khóa, Open Graph và Twitter card khai báo ở `src/app/layout.tsx` (nội dung chung trong `src/lib/site.ts`). URL tuyệt đối lấy từ `APP_URL`, không có thì domain production Vercel tự cấp.
- Ảnh xem trước khi gửi link: `src/app/opengraph-image.tsx` (1200×630). Icon iPhone: `src/app/apple-icon.tsx` (PNG 180×180).
- Chỉ trang đăng nhập được index (`robots.txt` cho phép `/login`, `sitemap.xml` chỉ có `/login`). Các trang trong app chứa danh mục cá nhân nên gắn `noindex, nofollow` và bị chặn trong robots, phòng khi để trống `APP_PASSWORD`.
- `proxy.ts` bỏ qua robots, sitemap, ảnh Open Graph, icon để công cụ tìm kiếm và mạng xã hội đọc được cả khi bật mật khẩu.

## Phí giao dịch

- Lưu trong bảng `app_settings` (1 dòng), nhập ở Cài đặt theo %, phải từ 0 đến dưới 1%. Chưa lưu thì dùng 0,15% (hoặc `NEXT_PUBLIC_BUY_FEE_RATE`, `NEXT_PUBLIC_SELL_FEE_RATE` nếu có). Thuế bán 0,1% cố định.
- Mọi hàm tính có dùng phí (`breakEvenPrice`, `unrealizedPnl`, `tpChain`, `simulateDca`, `planHints`, `evaluatePrice`, `buyFee`, `sellFee`, `sellTax`) nhận tỷ lệ phí làm tham số bắt buộc. Server đọc từ database (`getFeeRates`), trình duyệt nhận qua `FeeRatesProvider`, nên form và server luôn tính giống nhau.
- Giá vốn và lãi đã chốt dùng số phí đã ghi trong từng lệnh, nên đổi tỷ lệ không làm đổi lệnh cũ.
- VPS và các công ty chứng khoán không có API công khai trả về biểu phí; phí còn tùy gói của từng tài khoản. Vì vậy phí do người dùng nhập, có ô tính % từ một lệnh đã khớp.

## Lãi theo kế hoạch chốt lời

- `tpPlanSummary` (`src/lib/plan-summary.ts`): cộng tiền lời của các nấc chốt lời còn chờ (chưa làm, chưa bỏ qua), mỗi nấc = (giá nấc × (1 − phí bán − thuế) − giá vốn TB) × số cổ bán ở nấc đó. Dùng đúng chuỗi chốt lời hiển thị ở trang chi tiết.
- Tính theo số cổ và giá vốn hiện tại. Khớp thêm nấc DCA thì giá vốn đổi, con số đổi theo. Kế hoạch không bán hết thì phần còn giữ sau nấc cuối không tính.
- Tổng quan: ô "Lãi theo kế hoạch" (tổng + % vốn) trong phần tóm tắt. Trang chi tiết: ô "Lãi theo kế hoạch".

## Tối ưu tải trang

- Cache phía trình duyệt khi chuyển trang (`experimental.staleTimes.dynamic = 300` trong `next.config.ts`): trong 5 phút, qua lại giữa các trang đã ghé thì hiện ngay, không gọi server. Ghi lệnh, sửa kế hoạch, nhập giá tay, "Cập nhật giá" đều gọi `revalidatePath` nên dữ liệu mới hiện ngay sau khi sửa. Giá do cron cập nhật ngầm hiện khi tải lại trang hoặc sau 5 phút. Chỉ đúng với bản build (`next build`/Vercel); `next dev` vẫn gọi lại trang mở đầu tiên.
- Mỗi request chỉ đọc mỗi bảng 1 lần (`cache()` của React): vị thế, lệnh, nấc đọc chung cho danh sách đang giữ, đã đóng và biểu đồ; số cảnh báo và tỷ lệ phí đọc 1 lần cho cả layout và trang. Tổng quan từ 11 xuống 5 câu SQL, Chi tiết từ 7 xuống 6.
- Database Neon đặt ở Singapore, cùng region với Vercel (`sin1`). Đổi database: `SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... npm run db:copy` (có `--dry-run`), chỉ đọc database cũ, database mới phải trống.

## Chọn ngày, popup trên điện thoại

- Ô ngày dùng lịch shadcn (Calendar trong Popover, `react-day-picker`): hiện dd/mm/yyyy, tuần bắt đầu thứ Hai, tiếng Việt, không chọn được ngày tương lai, gửi lên server dạng YYYY-MM-DD qua ô ẩn cùng tên.
- Lịch nằm trong bottom sheet thì popover gắn vào sheet (`container`), nếu gắn vào `<body>` sẽ bị che vì sheet ở lớp trên cùng. Sheet trượt bằng thuộc tính `translate` (lúc nghỉ là none) để không cắt popover.
- Trong popover, `--muted` được đổi thành nền xám nhạt vì shadcn dùng `bg-muted` làm nền, còn app dùng `--muted` làm màu chữ.
- Mở sheet, menu ☰ thì focus vào chính khung (không phải nút ✕), nên không hiện viền trên nút đóng.

## Thống kê lãi/lỗ (`/stats`)

- Nguồn: nến ngày DNSE (cao, thấp, đóng cửa), cache vài giờ. Phiên hôm nay chưa có nến thì dùng giá hiện tại.
- Mỗi phiên của 1 mã: số cổ và giá vốn TB lấy theo cuối ngày (đã tính lệnh trong ngày); lãi/lỗ tạm tính = (giá − giá vốn TB) × số cổ, chưa trừ phí và thuế bán. Ngày đã bán hết không tính.
- Cả danh mục: cộng đỉnh, đáy của từng mã trong phiên, nên là mức cao nhất có thể (các mã không nhất thiết lên đỉnh cùng lúc).
- Theo tháng/năm: phiên có lãi cao nhất, phiên có lỗ sâu nhất, lãi/lỗ cuối kỳ (phiên cuối), số phiên đóng cửa lời/lỗ. Kỳ chưa từng lời/lỗ thì ô tóm tắt ghi "Chưa lời"/"Không lỗ".
- Hàm thuần trong [src/lib/pnl-stats.ts](../src/lib/pnl-stats.ts), có unit test.
