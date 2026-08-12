import {
  CommentAdded,
  CourseCompleted,
  CoursePurchased,
  CourseRequested,
  CourseStatusChanged,
  PublisherApproved,
  PublisherRequested,
  UsernameChanged,
} from "../generated/Web3University/Web3University";
import {
  Comment,
  Completion,
  Course,
  PublisherApplication,
  Purchase,
  User,
} from "../generated/schema";

export function handlePublisherRequested(event: PublisherRequested): void {
  const id = event.params.applicant.toHexString();
  let application = new PublisherApplication(id);
  application.applicant = event.params.applicant;
  application.approved = false;
  application.requestedAt = event.block.timestamp;
  application.transactionHash = event.transaction.hash;
  application.save();
}

export function handlePublisherApproved(event: PublisherApproved): void {
  const id = event.params.publisher.toHexString();
  let application = PublisherApplication.load(id);
  if (application == null) {
    application = new PublisherApplication(id);
    application.applicant = event.params.publisher;
    application.requestedAt = event.block.timestamp;
  }
  application.approved = true;
  application.approvedAt = event.block.timestamp;
  application.approvedBy = event.params.admin;
  application.transactionHash = event.transaction.hash;
  application.save();
}

export function handleCourseRequested(event: CourseRequested): void {
  const id = event.params.courseId.toString();
  const course = new Course(id);
  course.onchainId = event.params.courseId;
  course.publisher = event.params.publisher;
  course.price = event.params.price;
  course.title = event.params.title;
  course.status = 0;
  course.createdAt = event.block.timestamp;
  course.updatedAt = event.block.timestamp;
  course.transactionHash = event.transaction.hash;
  course.save();
}

export function handleCourseStatusChanged(event: CourseStatusChanged): void {
  const course = Course.load(event.params.courseId.toString());
  if (course == null) return;
  course.status = event.params.status;
  course.updatedAt = event.block.timestamp;
  course.transactionHash = event.transaction.hash;
  course.save();
}

export function handleCoursePurchased(event: CoursePurchased): void {
  const id = event.params.buyer.toHexString() + "-" + event.params.courseId.toString();
  const purchase = new Purchase(id);
  purchase.course = event.params.courseId.toString();
  purchase.buyer = event.params.buyer;
  purchase.publisher = event.params.publisher;
  purchase.paidAmount = event.params.paidAmount;
  purchase.purchasedAt = event.params.purchasedAt;
  purchase.transactionHash = event.transaction.hash;
  purchase.save();
}

export function handleCommentAdded(event: CommentAdded): void {
  const comment = new Comment(event.params.commentId.toString());
  comment.course = event.params.courseId.toString();
  comment.commentId = event.params.commentId;
  comment.author = event.params.author;
  comment.content = event.params.content;
  comment.createdAt = event.params.createdAt;
  comment.transactionHash = event.transaction.hash;
  comment.save();
}

export function handleCourseCompleted(event: CourseCompleted): void {
  const id = event.params.student.toHexString() + "-" + event.params.courseId.toString();
  const completion = new Completion(id);
  completion.course = event.params.courseId.toString();
  completion.student = event.params.student;
  completion.certificateTokenId = event.params.certificateTokenId;
  completion.completedAt = event.params.completedAt;
  completion.transactionHash = event.transaction.hash;
  completion.save();
}

export function handleUsernameChanged(event: UsernameChanged): void {
  const id = event.params.account.toHexString();
  const user = new User(id);
  user.account = event.params.account;
  user.username = event.params.username;
  user.updatedAt = event.block.timestamp;
  user.transactionHash = event.transaction.hash;
  user.save();
}
