"""Taiwan's food places, house numbers, stations and districts from Overture Maps (open data on
Amazon's public bucket): only the row groups that touch Taiwan are read.

    python scrape/overture.py [--no-addresses]   -> .cache/*.parquet
"""
import concurrent.futures as cf
import os
import sys

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq

BOX = (118.0, 122.2, 21.7, 26.5)
KEEP = {
    'place': ['id', 'names', 'brand', 'addresses', 'taxonomy', 'confidence', 'operating_status', 'websites', 'bbox'],
    'division': ['names', 'subtype', 'class', 'country', 'hierarchies', 'bbox'],
    'infrastructure': ['names', 'subtype', 'class', 'bbox'],
    'address': ['street', 'number', 'unit', 'address_levels', 'country', 'bbox'],
}


def bucket():
    proxy = os.environ.get('HTTPS_PROXY')
    ca = os.environ.get('SSL_CERT_FILE') or os.environ.get('NODE_EXTRA_CA_CERTS')
    more = {'proxy_options': proxy} if proxy else {}
    if ca:
        more['tls_ca_file_path'] = ca
    return fs.S3FileSystem(anonymous=True, region='us-west-2', connect_timeout=15, request_timeout=60, **more)


def newest(s3):
    dirs = s3.get_file_info(fs.FileSelector('overturemaps-us-west-2/release'))
    return max(d.base_name for d in dirs if d.type == fs.FileType.Directory)


def read(s3, release, theme, kind, out):
    x0, x1, y0, y1 = BOX
    paths = [f.path for f in s3.get_file_info(fs.FileSelector(f'overturemaps-us-west-2/release/{release}/theme={theme}/type={kind}'))]

    def touching(path):
        f = pq.ParquetFile(s3.open_input_file(path))
        first = f.metadata.row_group(0)
        at = {first.column(i).path_in_schema: i for i in range(f.metadata.num_columns)}
        got = []
        for g in range(f.metadata.num_row_groups):
            s = {k: f.metadata.row_group(g).column(at['bbox.' + k]).statistics for k in ('xmin', 'xmax', 'ymin', 'ymax')}
            if s['xmin'].min <= x1 and s['xmax'].max >= x0 and s['ymin'].min <= y1 and s['ymax'].max >= y0:
                got.append((path, g))
        return got

    def rows(job):
        path, g = job
        f = pq.ParquetFile(s3.open_input_file(path))
        t = f.read_row_group(g, columns=[c for c in KEEP[kind] if c in f.schema_arrow.names])
        b = t['bbox'].combine_chunks()
        x, y = pc.struct_field(b, 'xmin'), pc.struct_field(b, 'ymin')
        inside = pc.and_(pc.and_(pc.greater(x, x0), pc.less(x, x1)), pc.and_(pc.greater(y, y0), pc.less(y, y1)))
        return t.append_column('x', x).append_column('y', y).drop_columns(['bbox']).filter(inside)

    with cf.ThreadPoolExecutor(12) as pool:
        jobs = [j for js in pool.map(touching, paths) for j in js]
        table = pa.concat_tables(list(pool.map(rows, jobs)), promote_options='permissive')
    pq.write_table(table, out)
    print(kind, release, table.num_rows, 'rows')
    return table.num_rows


if __name__ == '__main__':
    os.makedirs('.cache', exist_ok=True)
    s3 = bucket()
    release = newest(s3)
    n = read(s3, release, 'places', 'place', '.cache/places.parquet')
    read(s3, release, 'divisions', 'division', '.cache/divisions.parquet')
    read(s3, release, 'base', 'infrastructure', '.cache/infra.parquet')
    m = 5_000_000
    if '--no-addresses' not in sys.argv:
        m = read(s3, release, 'addresses', 'address', '.cache/addresses.parquet')
    if n < 500_000 or m < 5_000_000:
        sys.exit('far fewer rows than Taiwan has: not used')
    open('.cache/overture.txt', 'w').write(release)
