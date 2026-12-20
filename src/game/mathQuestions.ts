export interface MathQuestion {
  id: number;
  title: string;
  prompt: string;
  expectedValue: number;
  answerUnit?: string;
  tolerance: number;
}

/**
 * Exact 11 Grade-12 math problems sourced verbatim from
 * /public/assets/aistudio/bo_de_toan_12_11_cau_cho_AI_962f4667.md
 * with standard LaTeX delimiters \( ... \) and \[ ... \].
 */
export const MATH_QUESTIONS: readonly MathQuestion[] = [
  {
    id: 1,
    title: 'Câu 1',
    prompt: `Một doanh nghiệp dự định sản xuất một loại áo khoác mùa đông cao cấp với định mức tối đa 400 chiếc. Do thị trường có tính cạnh tranh, nếu doanh nghiệp sản xuất và bán ra \\(x\\) chiếc áo (\\(10\\le x\\le 400\\)) thì giá bán của mỗi chiếc áo sẽ giảm dần theo số lượng để kích cầu, được xác định bởi công thức
\\[P(x)=2400-0{,}6x\\]
(nghìn đồng/chiếc).

Biết rằng chi phí sản xuất bình quân cho một chiếc áo bao gồm chi phí nguyên vật liệu cố định và chi phí vận hành máy móc tăng dần theo quy mô, được mô hình hóa bởi hàm số
\\[G(x)=0{,}03x^2-15{,}6x+1440+\\frac{36000}{x}\\]
(nghìn đồng/chiếc).

Ngoài ra, nếu tổng lợi nhuận của doanh nghiệp vượt quá 100 triệu đồng, doanh nghiệp phải nộp thuế thu nhập đặc biệt bằng 10% cho phần lợi nhuận vượt quá 100 triệu đồng đó. Hỏi doanh nghiệp có thể thu về lợi nhuận sau thuế lớn nhất bằng bao nhiêu triệu đồng? (Làm tròn kết quả đến hàng đơn vị.)`,
    expectedValue: 779,
    answerUnit: 'triệu đồng',
    tolerance: 0.001,
  },
  {
    id: 2,
    title: 'Câu 2',
    prompt: `Gọi \\(M,m\\) lần lượt là giá trị lớn nhất và giá trị nhỏ nhất của hàm số
\\[y=(x^2-2)e^x\\]
trên đoạn \\([-2;1]\\). Tính giá trị của biểu thức \\(P=M+m\\) (làm tròn kết quả đến hàng phần mười).`,
    expectedValue: -2.8,
    tolerance: 0.01,
  },
  {
    id: 3,
    title: 'Câu 3',
    prompt: `Trong không gian \\(Oxyz\\), cho \\(A(3;0;0)\\), \\(B(0;3;0)\\), \\(C(0;0;3)\\). Điểm \\(M(a;b;c)\\) trong không gian thỏa mãn \\(M\\) không trùng với các điểm \\(O,A,B,C\\) và
\\[\\widehat{AMB}=\\widehat{BMC}=\\widehat{CMA}=90^\\circ.\\]
Khi đó, tổng \\(a+b+c\\) bằng bao nhiêu?`,
    expectedValue: 6,
    tolerance: 0.001,
  },
  {
    id: 4,
    title: 'Câu 4',
    prompt: `Trong không gian với hệ trục tọa độ \\(Oxyz\\) cho trước, đơn vị đo trên các trục là kilômét. Một ra đa phát hiện một máy bay chiến đấu di chuyển với vận tốc và hướng không đổi từ điểm \\(M(1000;600;14)\\) đến điểm \\(N\\) trong 30 phút. Nếu đến \\(N\\), máy bay tiếp tục giữ nguyên vận tốc và hướng bay thì tọa độ của máy bay sau 10 phút tiếp theo là \\(Q(1400;800;16)\\).

Biết một khẩu pháo ở vị trí \\(E(100;150;9{,}5)\\) được bắn ra với vận tốc không đổi, có độ lớn gấp 5 lần vận tốc của máy bay, nhằm bắn trúng máy bay tại vị trí \\(N\\). Hỏi sau bao nhiêu phút kể từ khi máy bay bắt đầu bay từ \\(M\\) thì người điều khiển pháo phải bắn?`,
    expectedValue: 6,
    answerUnit: 'phút',
    tolerance: 0.001,
  },
  {
    id: 5,
    title: 'Câu 5',
    prompt: `Một công ty công nghệ cung cấp gói lưu trữ dữ liệu doanh nghiệp với giá niêm yết 200.000 đồng/tháng và đang có 400 khách hàng. Phòng kinh doanh xác định được quy luật: cứ giảm giá 10.000 đồng thì sẽ có thêm 50 khách hàng mới.

Tuy nhiên, do hiện tượng quá tải băng thông, chi phí vận hành \\(C(n)\\) (nghìn đồng) không cố định mà biến thiên theo hàm bậc hai của số lượng khách hàng \\(n\\), được xác định bởi công thức
\\[C(n)=28n+0{,}01n^2+15000.\\]
Công ty cần chốt giá bán bao nhiêu nghìn đồng để lợi nhuận đạt mức tối đa?`,
    expectedValue: 160,
    answerUnit: 'nghìn đồng/tháng',
    tolerance: 0.001,
  },
  {
    id: 6,
    title: 'Câu 6',
    prompt: `Trong không gian hệ tọa độ \\(Oxyz\\), cho tứ diện \\(ABCD\\) với
\\[A(1;-4;2),\\quad B(2;1;-3),\\quad C(3;0;-2),\\quad D(2;-5;-1).\\]
Hoành độ của điểm \\(G\\) thỏa mãn
\\[\\overrightarrow{GA}+\\overrightarrow{GB}+\\overrightarrow{GC}+\\overrightarrow{GD}=\\vec{0}\\]
là bao nhiêu?`,
    expectedValue: 2,
    tolerance: 0.001,
  },
  {
    id: 7,
    title: 'Câu 7',
    prompt: `Một chủ nhà hàng kinh doanh phần ăn uống đã có chiến lược kinh doanh như sau: phí cố định được ước tính trong một năm là 65 triệu đồng; chi phí một phần ăn ước tính khoảng 28 nghìn đồng; giá niêm yết trên thực đơn là 40 nghìn đồng.

Giả định rằng tất cả các phần ăn chế biến sẵn đều được bán hết và ký hiệu \\(x\\) là số phần ăn trong một năm, giả sử \\(x\\) là số nguyên thuộc đoạn \\([5000;25000]\\). Mục tiêu của chủ nhà hàng là tạo ra lợi nhuận ít nhất 160 triệu đồng mỗi năm.

Biết rằng nhà hàng mở cửa 300 ngày một năm, hỏi trung bình mỗi ngày nhà hàng phải phục vụ ít nhất bao nhiêu phần ăn để đạt được mục tiêu trên?`,
    expectedValue: 62.5,
    answerUnit: 'phần ăn/ngày',
    tolerance: 0.01,
  },
  {
    id: 8,
    title: 'Câu 8',
    prompt: `Trong không gian \\(Oxyz\\), cho tam giác \\(ABC\\) có đỉnh \\(C(-2;2;2)\\) và trọng tâm \\(G(-1;1;2)\\). Biết điểm \\(A\\) thuộc mặt phẳng \\((Oxy)\\) và điểm \\(B\\) thuộc trục \\(Oz\\). Khi đó,
\\[\\overrightarrow{AB}=(m;n;p).\\]
Tính \\(m+n+p\\).`,
    expectedValue: 4,
    tolerance: 0.001,
  },
  {
    id: 9,
    title: 'Câu 9',
    prompt: `Trong không gian \\(Oxyz\\), cho các điểm
\\[A(1;0;2),\\quad B(-1;2;2),\\quad C(3;1;1).\\]
Gọi \\(M(a;b;c)\\) là điểm thuộc mặt phẳng \\((Oxz)\\) sao cho biểu thức
\\[S=2\\,\\overrightarrow{MA}\\cdot\\overrightarrow{MB}+\\overrightarrow{MB}\\cdot\\overrightarrow{MC}+3\\,\\overrightarrow{MC}\\cdot\\overrightarrow{MA}\\]
đạt giá trị nhỏ nhất. Khi đó, giá trị của
\\[T=6a-5b+3c\\]
bằng bao nhiêu?`,
    expectedValue: 12,
    tolerance: 0.001,
  },
  {
    id: 10,
    title: 'Câu 10',
    prompt: `Một công ty chuyên phát nhanh cần vận chuyển một lô hàng trên quãng đường dài 200 km bằng một xe tải. Giả sử xe chạy với vận tốc không đổi bằng \\(v\\) (km/h) trên suốt quãng đường đó, với mức tiêu thụ dầu của xe được mô hình hóa bởi hàm số
\\[C(v)=\\frac{5}{v}+\\frac{v}{512}\\]
(lít/km), với \\(v>0\\).

Biết chi phí trả cho tài xế là 150 nghìn đồng/giờ và giá dầu là 20 nghìn đồng/lít. Hỏi chi phí thấp nhất (đơn vị: nghìn đồng, bao gồm tiền công trả cho tài xế và tiền dầu) cho chuyến vận chuyển hàng đó là bao nhiêu?`,
    expectedValue: 1250,
    answerUnit: 'nghìn đồng',
    tolerance: 0.001,
  },
  {
    id: 11,
    title: 'Câu 11',
    prompt: `Trong không gian với hệ tọa độ \\(Oxyz\\), cho hình thang lồi \\(ABCD\\) có hai đáy \\(AB\\) và \\(CD\\), với các đỉnh theo thứ tự \\(A-B-C-D\\). Biết
\\[A(1;2;0),\\quad B(2;0;-2),\\quad C(6;1;-1)\\]
và diện tích hình thang bằng \\(6\\sqrt{2}\\). Giả sử đỉnh \\(D(a;b;c)\\). Tính
\\[P=3a+b-c.\\]`,
    expectedValue: 19,
    tolerance: 0.001,
  },
];

export const MATH_HINT_QUIPS: readonly string[] = [
  'Good luck!',
  'Chúc may mắn nha!',
  'Tự giải đi bạn ơi!',
  'Cố lên nhé!',
];

export function pickRandomMathQuestion(
  rng: () => number = Math.random,
  excludeId?: number,
): MathQuestion {
  const pool =
    excludeId !== undefined && MATH_QUESTIONS.length > 1
      ? MATH_QUESTIONS.filter((q) => q.id !== excludeId)
      : MATH_QUESTIONS;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx];
}

/**
 * Parses a numeric answer entered in either Vietnamese (`-2,8`, `62,5`, `1 250`)
 * or standard decimal notation (`-2.8`, `62.5`), ignoring optional unit suffixes.
 */
export function parseNumericMathAnswer(raw: string): number | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;

  // Replace unicode minus signs with ASCII minus
  s = s.replace(/[−–—]/g, '-');

  // Remove optional trailing Vietnamese unit text
  s = s.replace(/\s*(triệu\s*đồng|triệu|nghìn\s*đồng\/tháng|nghìn\s*đồng|nghìn|phần\s*ăn\/ngày|phần\s*ăn|phút|đồng)\s*$/i, '');

  // Strip spaces used as separators
  s = s.replace(/\s+/g, '');

  // If both comma and dot appear, treat dot as thousands separator and comma as decimal
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }

  // Strictly match signed decimal number
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

export function isMathAnswerCorrect(question: MathQuestion, rawInput: string): boolean {
  const parsed = parseNumericMathAnswer(rawInput);
  if (parsed === null) return false;
  return Math.abs(parsed - question.expectedValue) <= question.tolerance;
}
