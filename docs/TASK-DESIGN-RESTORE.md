# Task design restore point

The task section defaults to Review view. Select **Previous list** above the task area to return to the earlier list layout without changing any tasks, files, clock records, or permissions.

The version before this redesign is preserved in GitHub commit `f9379b7459ef4b2c6ffbf85247991e8a754b2857`. A future task-only rollback should restore the task presentation from that revision rather than roll back the live database or the newer inactivity timer fix. The current code keeps the original taskTable renderer alongside the new TaskReview renderer.
