import { Layout } from './components/Layout';
import { useRoute } from './lib/router';
import { Dashboard } from './pages/Dashboard';
import { CoursePage } from './pages/CoursePage';
import { LessonPage } from './pages/LessonPage';
import { PracticePage } from './pages/PracticePage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { ExamPage } from './pages/ExamPage';
import { RevisionPage } from './pages/RevisionPage';
import { ProgressPage } from './pages/ProgressPage';
import { EmptyState } from './components/Content';
import { href } from './lib/router';

export function App() {
  const route = useRoute();
  const [page, param] = route;

  let content;
  switch (page) {
    case undefined:
      content = <Dashboard />;
      break;
    case 'course':
      content = <CoursePage />;
      break;
    case 'lesson':
      content = <LessonPage key={param} id={param} />;
      break;
    case 'practice':
      content = <PracticePage initialLesson={param} />;
      break;
    case 'flashcards':
      content = <FlashcardsPage />;
      break;
    case 'exam':
      content = <ExamPage />;
      break;
    case 'revision':
      content = <RevisionPage initialTab={param} />;
      break;
    case 'progress':
      content = <ProgressPage />;
      break;
    default:
      content = (
        <EmptyState icon="alert" title="الصفحة غير موجودة">
          <a className="btn btn-primary" href={href('/')}>العودة للرئيسية</a>
        </EmptyState>
      );
  }

  return <Layout route={route}>{content}</Layout>;
}
