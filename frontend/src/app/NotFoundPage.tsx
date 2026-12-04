import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
import { uz } from '../i18n/uz';

export function NotFoundPage() {
  return (
    <Card>
      <p className="font-han text-4xl" lang="zh-CN">找不到</p>
      <p className="mt-2">{uz.errors.NOT_FOUND}</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-brand">
        {uz.nav.home}
      </Link>
    </Card>
  );
}
