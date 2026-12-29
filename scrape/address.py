"""A Taiwan street address read into its parts, so two ways of writing the
same door meet: 台北市中山區新生北路2段137巷38-1號 and 臺北市 中山區 新生北路二段１３７巷 ３８號 之１."""
import re
import unicodedata

COUNTIES = ('臺北市 新北市 桃園市 臺中市 臺南市 高雄市 基隆市 新竹市 嘉義市 新竹縣 苗栗縣 彰化縣 南投縣 雲林縣 '
            '嘉義縣 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣').split()
HAN = '零一二三四五六七八九'


def han(n):
    n = int(n)
    if n < 10:
        return HAN[n]
    if n < 20:
        return '十' + (HAN[n - 10] if n > 10 else '')
    return HAN[n // 10] + '十' + (HAN[n % 10] if n % 10 else '') if n < 100 else str(n)


def street_key(s):
    s = unicodedata.normalize('NFKC', s or '').replace('台', '臺')
    s = re.sub(r'\s+', '', s)
    s = re.sub(r'(\d+)(?=段)', lambda m: han(m[1]), s)
    # 十一街 and 11街 are the same street.
    return re.sub(r'(\d+)(?=[街路])', lambda m: han(m[1]), s)


def parse(raw):
    """(county, district, street, number, sub), any of the first two None; None when no door can be read."""
    s = unicodedata.normalize('NFKC', raw or '').replace('台', '臺')
    s = re.sub(r'[\s,，、\x00-\x1f]+', '', s)
    s = re.sub(r'^(?:\d{3,6})?(?:臺灣省?)?(?:\d{3,6})?', '', s)
    county = next((c for c in COUNTIES if s.startswith(c)), None)
    if county:
        s = s[len(county):]
    m = re.match(r'(?:\d{3,6})?([^\d路街段巷號]{1,3}?[區鄉鎮市])', s)
    district = m[1] if m else None
    if m:
        s = s[m.end():]
    s = re.sub(r'^[^\d路街道段巷弄號]{1,4}?[里村](?=.*[路街道巷號])', '', s)
    s = re.sub(r'^\d+鄰', '', s)
    m = re.match(r'(.*?[^\d])(\d+)(?:[-之](\d+))?號(?:之(\d+))?', s)
    if not m or len(m[1]) > 24:
        return None
    return county, district, street_key(m[1]), int(m[2]), int(m[3] or m[4] or 0)


def name_key(s):
    """A restaurant's name without its branch, spaces or marks."""
    s = unicodedata.normalize('NFKC', s or '').replace('台', '臺').lower()
    s = re.sub(r'[(\[【（].*?[)\]】）]', '', s)
    return re.sub(r'[^\w]|_', '', s)
